import { test, expect } from '../../fixtures';
import { UploadStudentsPage } from '../../pages/upload-students.page';
import { createSchool } from '../../data/schools';
import students from '../../data/students.json';

test('A file that is not a CSV is rejected', async ({ page, api }) => {
  const upload = new UploadStudentsPage(page);
  await upload.open(await createSchool(api));
  await upload.upload(students.notCsv.filename, students.notCsv.csv);
  await expect(upload.message()).toContainText(/csv/i);
});
