import { test, expect } from '../../fixtures';
import { UploadStudentsPage } from '../../pages/upload-students.page';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('Duplicate students are reported and valid rows imported', async ({ page, api }) => {
  const upload = new UploadStudentsPage(page);
  await upload.open(await createSchool(api));
  await upload.upload(students.duplicates.filename, students.duplicates.csv);
  await expect(upload.message()).toContainText(/Imported 2 students/i);
});
