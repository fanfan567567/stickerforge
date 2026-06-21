export interface Tag {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface CreateTagDTO {
  name: string;
  color?: string;
}

export interface StickerTag {
  stickerId: string;
  tagId: string;
}
