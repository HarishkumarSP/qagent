import { test, expect } from '../../fixtures';
import { ContactPage } from '../../pages/contact.page';
import data from '../../data/invalid-email-and-empty-required-fields-show-error-70b3.json';

test('Invalid email and empty required fields show errors without submitting', async ({ page }) => {
  const contact = new ContactPage(page);
  await contact.open();
  await contact.acceptCookies();

  await expect(contact.name()).toBeVisible();
  await expect(contact.name()).toHaveJSProperty('required', true);
  await expect(contact.workEmail()).toHaveJSProperty('required', true);
  await expect(contact.phone()).toHaveJSProperty('required', true);
  await expect(page.getByText('Name *', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Work Email *', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Phone *', { exact: true }).first()).toBeVisible();

  await contact.name().fill(data.name);
  await contact.workEmail().fill(data.invalidEmail);
  await contact.workEmail().press('Tab');

  await contact.phone().click();
  await contact.phone().press('Tab');

  await expect(page.getByText(data.emailError).first()).toBeVisible();
  await expect(page.getByText(data.requiredError).first()).toBeVisible();

  // Nothing submitted: still on the contact page with the entered values kept.
  await expect(page).toHaveURL(/\/contact-us\/?$/);
  await expect(contact.name()).toHaveValue(data.name);
  await expect(contact.submit()).toBeVisible();
});
