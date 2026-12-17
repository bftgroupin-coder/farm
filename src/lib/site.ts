/** Public site details used for SEO (canonical links, sitemap, Open Graph). */
export const SITE_NAME = "Farm Management";
export const SITE_DESCRIPTION =
  "Farm management for dairy and goat farms: track cows, calves, goat batches and vaccinations, daily milk, expenses, profit & loss and staff salaries.";

/**
 * The site's public address, used in reset-password emails and for SEO.
 * Set NEXT_PUBLIC_SITE_URL to it (e.g. https://farm.example.com). On Vercel
 * without it, the project's production address is used, which Vercel sets
 * itself; on your own computer, http://localhost:3000.
 * Never taken from the request: a forged Host header would otherwise put an
 * attacker's address in the emailed reset link.
 */
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || vercelUrl || "http://localhost:3000").replace(/\/+$/, "");

/** Owner-only screens: kept out of search engines. */
export const PRIVATE_PATHS = ["/dashboard", "/cows", "/goats", "/milk", "/expenses", "/profit", "/salary"];
