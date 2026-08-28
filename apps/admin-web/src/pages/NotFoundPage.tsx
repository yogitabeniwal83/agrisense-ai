import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section>
      <h1 className="text-3xl font-bold">Page not found</h1>
      <Link className="mt-4 inline-block text-emerald-700 underline" to="/">
        Return home
      </Link>
    </section>
  );
}
