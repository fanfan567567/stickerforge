export interface Collection {
  id: string;
  name: string;
  description: string;
  iconStickerId: string | null;
  parentId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCollectionDTO {
  name: string;
  description?: string;
  iconStickerId?: string;
  parentId?: string;
  sortOrder?: number;
}

export interface UpdateCollectionDTO {
  name?: string;
  description?: string;
  iconStickerId?: string;
  parentId?: string;
  sortOrder?: number;
}

export interface CollectionTreeNode extends Collection {
  children: CollectionTreeNode[];
  stickerCount: number;
}

export interface StickerCollection {
  stickerId: string;
  collectionId: string;
  sortOrder: number;
  addedAt: string;
}
