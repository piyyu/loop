"use client";

import { useLayoutEffect, useRef } from "react";
import {
  ChevronRight,
  ListMusic,
  Heart,
  History,
  Download,
  Search,
  Users,
  Settings,
  Plus,
  LogIn,
  LogOut,
  SkipForward,
  Play,
  Pause,
  Music2,
  Import,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useNavigationStore } from "@/stores/navigation-store";
import type { MenuItem } from "@/types/navigation";

const icons = new Map(
  Object.entries({
    playlists: ListMusic,
    "import-playlist": Import,
    sync: RefreshCw,
    remove: Trash2,
    favorites: Heart,
    "recently-played": History,
    downloads: Download,
    search: Search,
    party: Users,
    settings: Settings,
    create: Plus,
    join: LogIn,
    leave: LogOut,
    skip: SkipForward,
    "▶": Play,
    "❙❙": Pause,
    "♬": Music2,
  }),
);

export function MenuList({
  items,
  selectedIndex,
}: {
  items: MenuItem[];
  selectedIndex?: number;
}) {
  const storeIndex = useNavigationStore((s) => s.selectedIndex);
  const activeIndex = selectedIndex ?? storeIndex;
  const active = useRef<HTMLButtonElement>(null);
  const latest = useRef(items);
  const ids = JSON.stringify(items.map((item) => item.id));

  // Wheel actions must see the latest input values, even when row IDs stay the same.
  useLayoutEffect(() => {
    latest.current = items;
  });
  useLayoutEffect(() => {
    const { currentScreen, selectedIndex } = useNavigationStore.getState();
    const registered = latest.current.map((item, i) => ({
      ...item,
      action: item.action ? () => latest.current[i]?.action?.() : undefined,
    }));
    useNavigationStore.setState({
      currentScreen: { ...currentScreen, items: registered },
      selectedIndex: Math.max(
        0,
        Math.min(selectedIndex, registered.length - 1),
      ),
    });
    return () => {
      const { currentScreen } = useNavigationStore.getState();
      if (currentScreen.items === registered)
        useNavigationStore.setState({
          currentScreen: { ...currentScreen, items: [] },
        });
    };
  }, [ids]);
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, ids]);

  return (
    <div className="menu-list" aria-label="Menu items">
      {items.map((item, i) => {
        const Icon = icons.get(item.id) ?? icons.get(item.icon ?? "");
        return (
          <button
            key={item.id}
            ref={i === activeIndex ? active : null}
            className="menu-row"
            data-active={i === activeIndex}
            onClick={() => {
              const nav = useNavigationStore.getState();
              nav.setSelectedIndex(i);
              nav.select();
            }}
          >
            {item.albumArt ? (
              <span
                className="size-10 rounded-sm bg-cover bg-center"
                style={{
                  backgroundImage: `url(${JSON.stringify(item.albumArt)})`,
                }}
              />
            ) : Icon ? (
              <Icon size={20} />
            ) : (
              item.icon && <span>{item.icon}</span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{item.label}</span>
              {item.subtitle && (
                <small className="block truncate">{item.subtitle}</small>
              )}
            </span>
            {item.hasArrow && <ChevronRight size={18} />}
          </button>
        );
      })}
    </div>
  );
}
