/** Public site details used for SEO (canonical links, sitemap, Open Graph). */
export const SITE_NAME = "Farm Management";
export const SITE_DESCRIPTION =
  "Farm management for dairy and goat farms: track cows, calves, goat batches and vaccinations, daily milk, expenses, profit & loss and staff salaries.";

/** Set NEXT_PUBLIC_SITE_URL to the deployed address, e.g. https://farm.example.com */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Owner-only screens: kept out of search engines. */
export const PRIVATE_PATHS = ["/dashboard", "/cows", "/goats", "/milk", "/expenses", "/profit", "/salary"];
