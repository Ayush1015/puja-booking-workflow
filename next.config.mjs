/** @type {import('next').NextConfig} */
const nextConfig = {
  // @libsql/client loads native bindings for local files; keep it external.
  serverExternalPackages: ["@libsql/client"],
};

export default nextConfig;
