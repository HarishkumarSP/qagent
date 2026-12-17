# School Onboarding Portal: Requirements v1.0

This is the document we upload to QAgent in US-01. It deliberately does **not** describe the click path; the agent has to discover that itself.

## R1. Sign in
Users sign in with email and password. Wrong credentials show an error and the user stays on the sign-in page.

## R2. Roles
There are two roles: **School administrator** and **Teacher**. Only administrators can onboard schools or upload students. A teacher who opens an administrator page sees "Access denied".

## R3. View schools
Every signed-in user can see the list of onboarded schools with name, code, city and number of students.

## R4. Onboard a school
An administrator can onboard a new school with: school name, school code (3–10 capital letters or digits), contact email and city. All fields are required. Missing or invalid fields show a message next to the field and nothing is saved.

## R5. Unique school names
Two schools cannot have the same name (case-insensitive). A duplicate is rejected with a clear message.

## R6. Upload students
An administrator can upload a CSV of students for a school. Required columns: `student_id`, `name`, `grade`. On success the user sees how many students were imported, and they appear in the school's student list.

## R7. CSV validation
- A CSV with missing columns is rejected with an error naming the missing columns.
- Only `.csv` files are accepted; other file types are rejected with a helpful message.
- Files larger than 1 MB are rejected with a helpful message.

## R8. Duplicate students
If the CSV contains a `student_id` that is repeated, or that already exists in the school, the duplicates are reported back to the user and all valid rows are still imported.

## R9. Bulk export of students to PDF
Administrators can export a school's student list as a PDF.
<!-- Not implemented on purpose: QAgent should flag R9 as "not found" (US-02 AC4). -->
