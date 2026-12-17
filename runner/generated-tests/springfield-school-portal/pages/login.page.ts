// App map of 2026-12-17T11:39:06.659+00:00
import type { Page } from '@playwright/test';

export class LoginPage {
  constructor(private readonly page: Page) {}
  heading = () => this.page.getByRole('heading', { name: 'Sign in', level: 1 });
  username = () => this.page.getByRole('textbox', { name: 'Username' });
  password = () => this.page.getByRole('textbox', { name: 'Password' });
  submit = () => this.page.getByRole('button', { name: 'Sign in' });
  error = () => this.page.getByText('Invalid username or password');

  open = () => this.page.goto('/login');
  async login(username: string, password: string) {
    await this.username().fill(username);
    await this.password().fill(password);
    await this.submit().click();
  }
}
