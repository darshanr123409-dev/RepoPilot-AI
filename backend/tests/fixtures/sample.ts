import { apiClient } from './client';

export interface RepoSummary {
  id: string;
  name: string;
}

export class RepoService {
  async fetchAll(): Promise<RepoSummary[]> {
    return apiClient.get('/repos');
  }
}

export const RepoCard = ({ name }: { name: string }) => {
  return name;
};
