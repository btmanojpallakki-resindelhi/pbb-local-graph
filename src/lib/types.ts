export interface NodeRecord {
  id: number;
  title: string;
  content: string;
  project: string | null;
  tags: string[];
  source: string | null;
  createdAt: string;
  updatedAt: string;
  searchScore?: number;
  searchSnippet?: string;
}

export interface CreateNodeInput {
  title: string;
  content: string;
  project?: string | null;
  tags?: string[];
  source?: string | null;
}

export interface UpdateNodeInput {
  title?: string;
  content?: string;
  project?: string | null;
  tags?: string[];
  source?: string | null;
}
