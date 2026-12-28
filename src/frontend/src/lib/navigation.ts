export interface MenuPage {
  label: string;
  href: string;
}

export interface MenuItem {
  label: string;
  /** The first page is where the menu item goes. Several show as tabs. */
  pages: MenuPage[];
}

const single = (label: string, href: string): MenuItem => ({
  label,
  pages: [{ label, href }],
});

/** The whole menu. Related pages share one item, and switch with tabs. */
export const MENU: MenuItem[] = [
  single("Home", "/"),
  {
    label: "Budgets",
    pages: [
      { label: "Budgets", href: "/budgets" },
      { label: "Templates", href: "/templates" },
    ],
  },
  {
    label: "Bills and income",
    pages: [
      { label: "Bills", href: "/bills" },
      { label: "Income", href: "/income" },
    ],
  },
  {
    label: "Transactions",
    pages: [
      { label: "Search", href: "/search" },
      { label: "Statement", href: "/statement" },
      { label: "Receipts", href: "/receipts" },
    ],
  },
  {
    label: "Reports",
    pages: [
      { label: "Report", href: "/reports" },
      { label: "Charts", href: "/charts" },
      { label: "Year in review", href: "/annual-summary" },
    ],
  },
  single("Insights", "/insights"),
  {
    label: "Savings",
    pages: [
      { label: "Goals", href: "/savings-goals" },
      { label: "Accounts", href: "/accounts" },
    ],
  },
  single("Notes", "/notes"),
];

/** The menu item a page belongs to, including pages under it (/budgets/12). */
export function menuItemFor(pathname: string): MenuItem | undefined {
  return MENU.find((item) =>
    item.pages.some(
      ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
    ),
  );
}
