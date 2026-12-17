// App map of 2026-12-17T11:39:06.659+00:00
import type { Page } from '@playwright/test';

export class SchoolDetailPage {
  constructor(private readonly page: Page) {}
  heading = () => this.page.getByRole('heading', { level: 1 });
  table = () => this.page.getByRole('table');
  studentRows = () => this.page.getByRole('row');
  studentCell = (studentId: string) => this.page.getByRole('cell', { name: studentId, exact: true });
  notFound = () => this.page.getByText('School not found');

  open = (id: string) => this.page.goto(`/schools/${id}`);
}
