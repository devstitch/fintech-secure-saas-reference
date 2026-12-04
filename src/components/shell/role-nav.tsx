import { navItemsForRole, type AppRole } from "@/shared/roles";

export function RoleNav({
  role,
  currentPath,
}: {
  role: AppRole;
  currentPath?: string;
}) {
  const items = navItemsForRole(role);
  return (
    <nav aria-label="Area" data-testid="role-nav" data-role={role}>
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-3 p-0">
        {items.map((item) => {
          const current = currentPath === item.href;
          return (
            <li key={item.href}>
              <a
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={
                  role === "CUSTOMER"
                    ? "text-sm font-medium text-landing-muted no-underline hover:text-landing-ink aria-[current=page]:text-landing-ink aria-[current=page]:underline"
                    : "font-semibold text-ink no-underline hover:text-accent hover:underline aria-[current=page]:text-accent aria-[current=page]:underline"
                }
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
