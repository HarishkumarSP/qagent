import { test, expect } from '../../fixtures';
import { UploadStudentsPage } from '../../pages/upload-students.page';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('Import a valid student CSV', async ({ page, api }) => {
  const upload = new UploadStudentsPage(page);
  await upload.open(await createSchool(api));
  await upload.upload(students.valid.filename, students.valid.csv);
  await expect(upload.message()).toContainText(/Imported 2 students/i);
});
