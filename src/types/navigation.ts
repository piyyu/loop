// Navigation types for iPod menu system

export type ScreenId =
  | "home"
  | "music"
  | "playlists"
  | "spotify-import"
  | "playlist-detail"
  | "albums"
  | "artists"
  | "artist-detail"
  | "songs"
  | "favorites"
  | "downloads"
  | "recently-played"
  | "search"
  | "party"
  | "party-join"
  | "party-room"
  | "settings"
  | "now-playing"
  | "cover-flow"
  | "equalizer"
  | "lyrics"
  | "stats";

export interface MenuItem {
  id: string;
  label: string;
  icon?: string;
  albumArt?: string | null;
  screen?: ScreenId;
  action?: () => void;
  hasArrow?: boolean;
  subtitle?: string;
  data?: Record<string, unknown>;
}

export interface Screen {
  id: ScreenId;
  title: string;
  items?: MenuItem[];
  data?: Record<string, unknown>;
}

export type TransitionDirection = "left" | "right" | "none";
