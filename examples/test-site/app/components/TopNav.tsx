"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import ComposerModal from "./ComposerModal";

export default function TopNav() {
  const pathname = usePathname();
  const [composerOpen, setComposerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(event.target as Node)) setUserMenuOpen(false);
    }
    document.addEventListener("click", onClickOutside);
    return () => document.removeEventListener("click", onClickOutside);
  }, []);

  function isActive(href: string) {
    return pathname === href ? "active" : "";
  }

  return (
    <>
      <header className="topnav">
        <span className="brand" data-uiprobe="brand">uiprobe-lab</span>
        <nav className="links">
          <Link href="/" data-uiprobe="nav-home" className={isActive("/")}>Home</Link>
          <Link href="/posts" data-uiprobe="nav-posts" className={isActive("/posts")}>Posts</Link>
          <Link href="/settings" data-uiprobe="nav-settings" className={isActive("/settings")}>Settings</Link>
        </nav>
        <span className="spacer" />
        <div className="right">
          <button
            data-uiprobe="composer-trigger"
            className="primary"
            type="button"
            onClick={() => setComposerOpen(true)}
          >
            + New post
          </button>
          <div className="user-menu" ref={menuRef}>
            <button
              data-uiprobe="user-menu-trigger"
              type="button"
              onClick={() => setUserMenuOpen((value) => !value)}
            >
              Acct ▾
            </button>
            {userMenuOpen && (
              <div className="user-menu-pop" data-uiprobe="user-menu-pop">
                <Link href="/settings">Settings</Link>
                <Link href="/">Sign out</Link>
              </div>
            )}
          </div>
        </div>
      </header>
      {composerOpen && <ComposerModal onClose={() => setComposerOpen(false)} />}
    </>
  );
}
