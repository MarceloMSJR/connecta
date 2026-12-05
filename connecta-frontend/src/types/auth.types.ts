export type Role = 'ADMIN' | 'USER';

export interface Photo { id: number; photo_url: string; is_primary: boolean | number; }
export interface Interest { id: number; name: string; }

export interface User {
  id: number;
  name: string;
  email: string;
  birth_date: string;
  gender: string;
  interested_in: string;
  role: Role;
  bio?: string | null;
  profession?: string | null;
  city?: string | null;
  state?: string | null;
  relationship_goal?: string | null;
  primary_photo?: string | null;
  photos?: Photo[];
  interests?: Interest[];
}

export interface LoginDTO { email: string; password: string; }
export interface RegisterDTO {
  name: string; email: string; password: string; confirmPassword: string; birth_date: string;
  gender: string; interested_in: string; accept_terms: boolean;
}
export interface AuthResponse { message: string; token: string; user: User; }

export interface DiscoverProfile {
  id: number; name: string; age: number; city: string; state: string;
  profession?: string | null; bio?: string | null; relationship_goal?: string | null;
  primary_photo?: string | null; photos?: Photo[]; interests?: Interest[];
}

export interface MatchItem {
  match_id: number; matched_at: string; partner_id: number; partner_name: string; age: number;
  photo_url?: string | null; last_message?: string | null; last_message_at?: string | null; unread_count: number;
}

export interface ChatMessage {
  id: number; match_id: number; sender_id: number; message: string;
  is_read: boolean | number; created_at: string; sender_name?: string;
}

export interface NotificationItem {
  id: number; type: string; content: string; reference_id: number | null; is_read: boolean | number; created_at: string;
}
