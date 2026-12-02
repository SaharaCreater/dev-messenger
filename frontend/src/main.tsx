export type UserRole = 'TeamLead' | 'Developer' | 'QA';
export type UserStatus = 'Online' | 'Coding' | 'Offline';
export type MessageType = 'text' | 'file' | 'github_event';
export type TaskStatus = 'To Do' | 'In Progress' | 'Done';
export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface User {
  id: number;
  username: string;
  role: UserRole;
  status: UserStatus;
}

export interface Channel {
  id: number;
  name: string | null;
  is_direct: boolean;
  webhook_token: string | null;
  member_ids: number[];
}

export interface ReplyPreview {
  id: number;
  content: string;
  message_type: MessageType;
  user: User | null;
}

export interface Message {
  id: number;
  channel_id: number;
  user_id: number | null;
  user: User | null;
  content: string;
  message_type: MessageType;
  metadata_json: Record<string, any> | null;
  reply_to_id: number | null;
  reply_to: ReplyPreview | null;
  created_at: string;
}

export interface Task {
  id: number;
  channel_id: number;
  source_message_id: number | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id: number | null;
  assignee: User | null;
  created_at: string;
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AttachmentPage } from './components/AttachmentPage';
import './index.css';

const attachment = /^\/attachments\/(\d+)\/(\d+)\/?$/.exec(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {attachment ? <AttachmentPage channelId={attachment[1]} messageId={attachment[2]} /> : <App />}
  </StrictMode>
);