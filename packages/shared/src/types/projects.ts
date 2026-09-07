export interface ProjectInfo {
  name: string;
  path: string;
}

export interface GetProjectsResponse {
  libraryRoot: string;
  projects: ProjectInfo[];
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
