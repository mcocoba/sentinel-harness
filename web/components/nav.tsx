'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'pipeline' },
  { href: '/runs', label: 'corridas' },
  { href: '/llm', label: 'modelos' },
  { href: '/verdicts', label: 'veredictos' },
  { href: '/fuentes', label: 'fuentes' },
  { href: '/empresas', label: 'empresas' },
  { href: '/sistema', label: 'sistema' },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav className="sticky top-0 z-40 border-b border-hairline bg-void/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
        <Link
          href="/"
          className="font-(family-name:--font-display) text-sm font-bold tracking-[0.2em] text-accent"
        >
          SENTINEL<span className="text-fog-dim">//</span>
        </Link>
        <div className="flex gap-1">
          {LINKS.map((link) => {
            const active =
              link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-md px-3 py-1 text-[11px] uppercase tracking-[0.2em] transition-colors ${
                  active
                    ? 'border border-accent-dim bg-accent/10 text-accent'
                    : 'border border-transparent text-fog hover:text-accent'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
