import { describe, it, expect } from "vitest";
import { getDiplomaImageLabel } from "./diplomaLabels";

describe("getDiplomaImageLabel", () => {
  it("returns expected labels for college graduation and diploma assets", () => {
    expect(getDiplomaImageLabel("/images/college-graduation.webp")).toBe(
      "College Graduation Portrait"
    );
    expect(getDiplomaImageLabel("/images/collegediploma.webp")).toBe(
      "College Diploma"
    );
  });

  it("returns expected labels for existing school milestones", () => {
    expect(getDiplomaImageLabel("/images/highschool-graduation.webp")).toBe(
      "Graduation Portrait"
    );
    expect(getDiplomaImageLabel("/images/highschool-diploma.webp")).toBe(
      "Senior High School Diploma"
    );
    expect(getDiplomaImageLabel("/images/moving-up-certificate.webp")).toBe(
      "Moving-Up Certificate"
    );
    expect(getDiplomaImageLabel("/images/moving-up.webp")).toBe(
      "Moving-Up Portrait"
    );
    expect(getDiplomaImageLabel("/images/elementary-certificate.webp")).toBe(
      "Elementary Certificate"
    );
    expect(getDiplomaImageLabel("/images/kinder-graduation.webp")).toBe(
      "Kindergarten Graduation Photo"
    );
  });

  it("returns default or custom fallback for unknown assets", () => {
    expect(getDiplomaImageLabel("/images/unknown.webp")).toBe("Document");
    expect(getDiplomaImageLabel("/images/unknown.webp", "Credential")).toBe(
      "Credential"
    );
  });
});
