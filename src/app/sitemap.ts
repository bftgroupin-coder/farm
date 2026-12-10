import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Only the public screens; everything else needs the owner's login. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/signup`, changeFrequency: "yearly", priority: 0.5 },
  ];
}
