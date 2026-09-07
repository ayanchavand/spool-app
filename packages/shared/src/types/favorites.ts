export interface ProjectFavoritesData {
  favorites: string[];
  updatedAt: string;
}

export interface GetFavoritesRequest {
  rootPath: string;
}

export interface GetFavoritesResponse {
  rootPath: string;
  favorites: string[];
  updatedAt: string;
}

export interface ToggleFavoriteRequest {
  rootPath: string;
  mediaPath: string;
  favorite?: boolean;
}

export interface ToggleFavoriteResponse {
  success: boolean;
  rootPath: string;
  favorites: string[];
  isFavorite: boolean;
}

export interface SetFavoritesRequest {
  rootPath: string;
  favorites: string[];
}

export interface SetFavoritesResponse {
  success: boolean;
  rootPath: string;
  favorites: string[];
}
