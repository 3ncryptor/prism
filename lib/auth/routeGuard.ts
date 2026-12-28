import type { UserRole } from "@/lib/schemas/user";

export function isProtectedPath(pathname: string): boolean {
  return pathname.startsWith("/student") || pathname.startsWith("/admin");
}

/** Where to send someone who may not see this page, or null if they may. */
export function resolveProtectedRouteRedirect(input: {
  pathname: string;
  role: UserRole | undefined;
}): string | null {
  const { pathname, role } = input;

  const isStudentPath = pathname.startsWith("/student");
  const isAdminPath = pathname.startsWith("/admin");

  if (!isStudentPath && !isAdminPath) {
    return null;
  }

  if (!role) {
    return "/sign-in";
  }

  if (isStudentPath && role !== "STUDENT") {
    return role === "ADMIN" ? "/admin" : "/sign-in";
  }

  if (isAdminPath && role !== "ADMIN") {
    return role === "STUDENT" ? "/student" : "/sign-in";
  }

  return null;
}
