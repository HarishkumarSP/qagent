import { test, expect } from '../../fixtures';
import { UploadStudentsPage } from '../../pages/upload-students.page';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('A CSV without the grade column is rejected', async ({ page, api }) => {
  const upload = new UploadStudentsPage(page);
  await upload.open(await createSchool(api));
  await upload.upload(students.missingColumn.filename, students.missingColumn.csv);
  await expect(upload.message()).toContainText(/grade/i);
});
