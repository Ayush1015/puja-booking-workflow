# Taking the app live

The booking workflow, the admin dashboard and the devotee portal all work
without any of this. What follows is only what turns the three mocked pieces
into real ones. Each section says what to create, what to paste where, and how
to prove it worked.

Nothing here costs money: WhatsApp's Cloud API test number, Razorpay test mode
and Brevo's free tier are all free. Live money and live WhatsApp both need
verification that only the account owner can complete.

---

## 1. WhatsApp (Meta WhatsApp Cloud API)

The app already sends booking notifications through Meta's Cloud API. Two
facts decide how it has to send:

- **Every booking notification is business-initiated**, and Meta only allows
  free-form text inside a 24-hour window that opens when the devotee messages
  the business number. So the default path is an **approved template**.
- **The template has to be approved** before it can send. Approval is usually
  minutes, sometimes a day.

### Create the app and number

1. Go to <https://developers.facebook.com/apps> and create an app of type
   **Business**.
2. In the app, add the **WhatsApp** product. Meta gives you a free test
   WhatsApp number and a temporary access token.
3. Under **WhatsApp > API setup**, add your own phone number as a **recipient**
   and verify it (the test number can only message verified recipients).
4. Copy the **Phone number ID** and the token. A temporary token expires in 24
   hours; for anything long-lived create a **system user** in Meta Business
   Settings and issue a permanent token with `whatsapp_business_messaging`
   permission.

### Submit the template

**WhatsApp Manager > Message templates > Create template**

- Name: `booking_status_update`
- Category: **Utility**
- Language: **English (en)**
- Body:

  ```
  Namaste {{1}}, an update on your {{2}} booking {{3}}: {{4}}. {{5}} - Aaradhya Setu
  ```

Five body variables, in that order: devotee name, puja name, booking id, what
changed, the useful detail (video link, amount, new date). The app fills them
from `lib/templates.ts` (`templateParams`). If you change the wording, change
the parameter order in the same commit or Meta will reject the send with a
"number of parameters" error.

Optional: a second template for login codes.

- Name: `otp_login`, category **Authentication**, one variable.

### Paste these into the environment

| Variable | Value |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | permanent token from the system user |
| `WHATSAPP_PHONE_NUMBER_ID` | the number's id, not the phone number |
| `WHATSAPP_TEMPLATE_NAME` | `booking_status_update` (default) |
| `WHATSAPP_TEMPLATE_LANG` | `en` (default) |
| `WHATSAPP_TEMPLATE_OTP` | `otp_login`, if you created it |
| `WHATSAPP_APP_SECRET` | Meta app > Settings > Basic > App secret |
| `WHATSAPP_VERIFY_TOKEN` | any string you choose, e.g. a long random one |

Then point the webhook at the app:

**WhatsApp > Configuration > Webhook > Edit**

- Callback URL: `https://<your-app>/api/webhooks/whatsapp`
- Verify token: the same value you put in `WHATSAPP_VERIFY_TOKEN`
- Subscribe to the **messages** field.

Without `WHATSAPP_APP_SECRET` the webhook refuses every delivery, by design:
an unauthenticated webhook would let anyone mark messages delivered or open
the 24-hour window.

### How to prove it works

1. Open a booking in the admin dashboard and move it one state forward.
2. The devotee's phone gets the template message.
3. The outbox shows channel `whatsapp` and, a few seconds later, `wa_status`
   `delivered` and then `read` once the devotee opens it - those come from the
   webhook, not from guessing.
4. Reply to the message from the devotee's phone. Within 24 hours the app
   switches to free-form text for that devotee, so messages read naturally
   instead of looking like a template.

If a send fails the row says `whatsapp-failed` and the server log carries
Meta's error code: 131047 means the template is not approved yet, 131026 means
the recipient has not opted in to the test number.

---

## 2. Payments (Razorpay, UPI)

The app creates real Razorpay orders and verifies signatures. Two things turn
it from test mode into money:

### Test mode (free, no KYC)

1. Create an account at <https://razorpay.com> (phone OTP and email).
2. **Settings > API keys > Generate test keys.**
3. Paste `RAZORPAY_KEY_ID` (starts `rzp_test_`) and `RAZORPAY_KEY_SECRET`.

The checkout then opens Razorpay's real UI in test mode: UPI, cards and
netbanking all work with Razorpay's test credentials and no money moves.

### Webhook (recommended even in test mode)

**Settings > Webhooks > Add**

- URL: `https://<your-app>/api/webhooks/razorpay`
- Secret: any string, paste it as `RAZORPAY_WEBHOOK_SECRET`
- Events: `payment.captured`, `payment.failed`

With the webhook in place a booking is marked paid by Razorpay's own event,
not by the browser staying open. The handler re-reads the payment from
Razorpay's API and refuses to mark anything paid when the captured amount does
not match the booking.

### Live mode

Live keys (`rzp_live_...`) appear only after Razorpay completes KYC: PAN, bank
account, business details. Only the account owner can do that. Once the live
keys replace the test keys in the environment, the checkout note changes by
itself from "Razorpay test mode" to "Secured by Razorpay", because the app
reads the mode from the key prefix.

### Refunds

Approving a cancellation of a paid booking now issues a real Razorpay refund
and writes the refund id to the audit log. In test mode the refund is a test
refund; live mode refunds real money.

---

## 3. Email (Brevo)

Booking notifications and login codes go out by email. Brevo's free tier
(300/day) can mail **any** recipient from a **verified sender address**, which
is why it is the default provider here. Resend's free tier without a verified
domain can only mail the account owner, so it is the fallback.

1. Account: <https://www.brevo.com> (free).
2. **Senders, Domains & Dedicated IPs > Senders > Add a sender**, add the
   address you want mail to come from, and click the verification link Brevo
   emails to it.
3. **SMTP & API > API keys > Generate a new API key.**
4. Environment:

| Variable | Value |
| --- | --- |
| `BREVO_API_KEY` | the API key |
| `EMAIL_FROM` | the verified sender address |
| `EMAIL_DAILY_CAP` | optional, default 100 |
| `EMAIL_ALLOWLIST` | optional. **Leave it unset for a real product**: when it is set, only those addresses receive real mail and everything else stays on the mock log |

Two guards stay on regardless: five emails per recipient per hour, and the
daily cap, so a public demo cannot be used to send spam from your domain.
Throttled mail is logged with channel `email-throttled` rather than dropped
silently.

### How to prove it works

1. Sign up a new devotee with a real email address.
2. Move a booking forward in the dashboard.
3. The email arrives from the verified sender; the outbox row says `email`.
4. Request a login code by email: the code arrives instead of being shown on
   screen.

---

## Environment variables, all in one place

See `.env.example`. Everything is optional: with none of them set the app runs
in demo mode, where every notification is stored with a `-mock` channel and
nothing leaves the server.
