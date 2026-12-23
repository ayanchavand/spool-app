export interface ProjectInfo {
  name: string;
  path: string;
}

export interface GetProjectsResponse {
  libraryRoot: string;
  projects: ProjectInfo[];
  /** Path of the listed project that was opened most recently. */
  lastProject?: string;
  /** The saved projects folder is on a disconnected drive; this is the local stand-in. */
  offline?: boolean;
}

export interface CreateProjectRequest {
  name: string;
  libraryRoot?: string;
}

export interface CreateProjectResponse {
  success: boolean;
  project: ProjectInfo;
}

export interface RenameProjectRequest {
  projectPath: string;
  newName: string;
}

export interface RenameProjectResponse {
  success: boolean;
  project: ProjectInfo;
}
