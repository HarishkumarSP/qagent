// App map of 2026-12-18T07:07:30.357+00:00
import type { Page } from '@playwright/test';

export class HomeArPage {
  constructor(private readonly page: Page) {}
  cookieAllowAll = () => this.page.getByRole('button', { name: 'Allow all' });
  products = () => this.page.getByRole('link', { name: 'المنتجات' });
  about = () => this.page.getByRole('link', { name: 'نبذة عنا' });
  careers = () => this.page.getByRole('link', { name: 'الوظائف' });
  resources = () => this.page.getByRole('link', { name: 'الموارد' });
  contact = () => this.page.getByRole('link', { name: 'تواصل معنا' });
  payrollLogin = () => this.page.getByRole('link', { name: 'تسجيل دخول الرواتب' });
  tryItNowHeader = () => this.page.getByRole('link', { name: 'جرّبها الآن' });
  learnMore = () => this.page.getByRole('link', { name: 'تعرف على المزيد' });
  tryItNow = () => this.page.getByRole('link', { name: 'جرّبه الآن' });
  switchToEnglish = () => this.page.getByRole('link', { name: 'التبديل إلى English' });
  mainHeading = () => this.page.getByRole('heading', { name: 'ادفع رواتب موظفيك بكل راحة واطمئنان', level: 1 });
  headings = () => this.page.getByRole('heading');

  open = () => this.page.goto('/ar/');
  async acceptCookies() {
    if (await this.cookieAllowAll().isVisible().catch(() => false)) await this.cookieAllowAll().click();
  }
}
