export type Session = {
  signed_in: boolean;
  username: string | null;
  user_id: number | null;
  error: string | null;
};

export type User = {
  id: number;
  username: string;
  avatar_url?: string | null;
  permalink_url?: string;
};

export type Track = {
  id: number;
  title: string;
  duration: number; // ms
  artwork_url: string | null;
  permalink_url: string;
  waveform_url: string | null;
  policy?: string;
  user?: User;
  description?: string | null;
  genre?: string | null;
  playback_count?: number | null;
  likes_count?: number | null;
  comment_count?: number | null;
  display_date?: string | null;
  created_at?: string | null;
  kind?: string;
};

export type Page<T> = { collection: T[]; next_href?: string | null };

export type StreamInfo = {
  url: string;
  protocol: string;
  mime: string;
  preset: string;
  snipped: boolean;
};

export type Waveform = { height: number; samples: number[] };

export type HistoryEntry = { track: Track; playedAt: number };

export type FeedItem = {
  type: string; // "track", "track-repost", "playlist", "playlist-repost", "track-promoted", …
  track?: Track;
  playlist?: Playlist;
  user?: User; // who posted or reposted it
  created_at?: string;
};

export type Playlist = {
  id: number;
  title: string;
  artwork_url: string | null;
  permalink_url?: string;
  track_count?: number;
  duration?: number;
  user?: User;
  kind?: string;
  is_album?: boolean;
  set_type?: string;
  tracks?: Partial<Track>[];
  description?: string | null;
};

export type LibraryItem = { type: string; playlist?: Playlist };

export type Comment = {
  id: number;
  body: string;
  timestamp: number | null; // ms into the track
  created_at: string;
  user?: User;
};

/** One row on the Discover page. Cards can be playlists, system playlists or others. */
export type Selection = {
  id: string | number;
  title: string;
  description?: string | null;
  items?: { collection: Card[] };
};

export type Card = {
  id?: number | string;
  urn?: string;
  kind?: string;
  title?: string;
  short_title?: string;
  short_description?: string;
  artwork_url?: string | null;
  calculated_artwork_url?: string | null;
  user?: User;
  tracks?: Partial<Track>[];
  track_count?: number;
};
