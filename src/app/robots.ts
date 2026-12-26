import type { MetadataRoute } from "next";
import { parseEnv } from "@/application/env";

export default function robots(): MetadataRoute.Robots {
  const envResult = parseEnv(process.env);
  const baseUrl = (envResult.ok ? envResult.data.APP_URL : "http://localhost:3000").replace(
    /\/+$/u,
    "",
  );

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/pt/admin", "/it/admin", "/pt/conta", "/it/conta", "/pt/2fa", "/it/2fa"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
