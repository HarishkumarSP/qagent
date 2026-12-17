import type { Page } from '@playwright/test';

export class UploadStudentsPage {
  constructor(private readonly page: Page) {}
  file = () => this.page.getByLabel('Student CSV file');
  submit = () => this.page.getByRole('button', { name: 'Upload' });
  message = () => this.page.getByRole('alert');

  open = (schoolId: number) => this.page.goto(`/schools/${schoolId}/upload`);
  async upload(filename: string, content: string) {
    await this.file().setInputFiles({ name: filename, mimeType: 'text/csv', buffer: Buffer.from(content) });
    await this.submit().click();
  }
}
