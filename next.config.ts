import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // Local development only: the FastAPI app (api/index.py) is served
    // separately (e.g. `uvicorn api.index:app --port 8000`), so proxy
    // /api/* to it. On Vercel, vercel.json routes /api/* to the Python
    // serverless function instead and this rewrite is disabled.
    if (process.env.NODE_ENV === "development") {
      return [
        {
          source: "/api/:path*",
          destination: "http://127.0.0.1:8000/api/:path*",
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
