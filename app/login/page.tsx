import { LoginForm } from "./LoginForm";

export default async function Page(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const next = one(sp.next);
  return (
    <LoginForm
      // Only same-site paths, so the login page can't be used as an open redirect.
      next={next && next.startsWith("/") && !next.startsWith("//") ? next : "/"}
      error={one(sp.error)}
    />
  );
}
