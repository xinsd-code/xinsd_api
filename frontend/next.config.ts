import type { NextConfig } from "next";

const javaBackend = process.env.JAVA_BACKEND_URL || "http://127.0.0.1:8080";

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  async redirects() {
    return [
      // SQL 编辑页在 /db-api-editor/[id]；旧路径若不加重定向会被 /db-api/:path* 代理到后端
      { source: "/db-api/editor/:id", destination: "/db-api-editor/:id", permanent: false },
    ];
  },
  async rewrites() {
    return {
      // 管理页就在 /db-api、/api-forward。afterFiles 会先被这两个页面挡住，
      // 子路径变成 Next 404 HTML。运行时必须在页面匹配前转到 Java，且至少带一段路径，避免吞掉管理页。
      beforeFiles: [
        { source: "/db-api/:path+", destination: `${javaBackend}/db-api/:path+` },
        { source: "/api-forward/:path+", destination: `${javaBackend}/api-forward/:path+` },
      ],
      afterFiles: [
        { source: "/api/:path*", destination: `${javaBackend}/api/:path*` },
        { source: "/mock/:path*", destination: `${javaBackend}/mock/:path*` },
        { source: "/open/:path*", destination: `${javaBackend}/open/:path*` },
      ],
    };
  },
};

export default nextConfig;
