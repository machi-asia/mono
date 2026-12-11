import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { describe, it, expect, afterEach } from "vitest";
import AboutSection from "./AboutSection";
import { certificatesData } from "../../data/certificates";
import { workCompanies, educationHistory } from "../../data/experience";

describe("AboutSection", () => {
    afterEach(() => {
        cleanup();
    });

    it("renders about heading and profile details", () => {
        render(<AboutSection />);
        expect(screen.getByRole("heading", { name: /About Me/i })).toBeInTheDocument();
        expect(screen.getByText(/Full Stack Developer/i)).toBeInTheDocument();
    });

    it("renders borderless stats without the removed manifesto block", () => {
        render(
            <AboutSection
                repos={[]}
                certificates={certificatesData}
                workCompanies={workCompanies}
                education={educationHistory}
            />
        );

        expect(screen.queryAllByTestId("manifesto-word")).toHaveLength(0);
        expect(screen.queryByTestId("about-parallax-panel")).not.toBeInTheDocument();
        expect(screen.queryByTestId("about-parallax-invert-shape")).not.toBeInTheDocument();

        expect(screen.getByText("Experience")).toBeInTheDocument();
        expect(screen.getByText("Projects")).toBeInTheDocument();
        expect(screen.getByText("Certificates")).toBeInTheDocument();
    });

    it("renders education timeline and opens diploma modal on thumbnail click", () => {
        render(
            <AboutSection
                repos={[]}
                certificates={certificatesData}
                workCompanies={workCompanies}
                education={educationHistory}
            />
        );

        expect(screen.getByText("B.S. Computer Science")).toBeInTheDocument();
        expect(screen.getByText("Senior High School")).toBeInTheDocument();

        const diplomaBtn = screen.getByRole("button", { name: /View Senior High School diploma 1/i });
        fireEvent.click(diplomaBtn);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toBeInTheDocument();
        expect(dialog).toHaveTextContent("Senior High School");
        expect(dialog).toHaveTextContent("Mapua Malayan Colleges Laguna");
    });

    it("opens B.S. Computer Science lightbox on the clicked image and supports navigation", () => {
        render(
            <AboutSection
                repos={[]}
                certificates={certificatesData}
                workCompanies={workCompanies}
                education={educationHistory}
            />
        );

        const collegeBtn1 = screen.getByRole("button", {
            name: /View B\.S\. Computer Science diploma 1/i,
        });
        const collegeBtn2 = screen.getByRole("button", {
            name: /View B\.S\. Computer Science diploma 2/i,
        });
        expect(collegeBtn1).toBeInTheDocument();
        expect(collegeBtn2).toBeInTheDocument();

        fireEvent.click(collegeBtn2);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toBeInTheDocument();
        expect(dialog).toHaveTextContent("B.S. Computer Science");
        expect(dialog).toHaveTextContent("Mapua Malayan Colleges Laguna");
        expect(dialog).toHaveTextContent("College Diploma");
        expect(dialog).toHaveTextContent("(2 / 2)");

        const openLink = within(dialog).getByRole("link", {
            name: /Open full resolution image in new tab/i,
        });
        expect(openLink).toHaveAttribute("href", "/images/collegediploma.webp");

        let activeImg = within(dialog).getByTestId("diploma-modal-active-image");
        expect(decodeURIComponent(activeImg.getAttribute("src") ?? "")).toContain(
            "/images/collegediploma.webp"
        );

        fireEvent.click(within(dialog).getByRole("button", { name: "Previous image" }));
        expect(dialog).toHaveTextContent("College Graduation Portrait");
        expect(dialog).toHaveTextContent("(1 / 2)");
        activeImg = within(dialog).getByTestId("diploma-modal-active-image");
        expect(decodeURIComponent(activeImg.getAttribute("src") ?? "")).toContain(
            "/images/college-graduation.webp"
        );

        fireEvent.keyDown(window, { key: "ArrowRight" });
        expect(dialog).toHaveTextContent("College Diploma");
        expect(dialog).toHaveTextContent("(2 / 2)");
        activeImg = within(dialog).getByTestId("diploma-modal-active-image");
        expect(decodeURIComponent(activeImg.getAttribute("src") ?? "")).toContain(
            "/images/collegediploma.webp"
        );

        fireEvent.click(within(dialog).getByRole("button", { name: "College Graduation Portrait" }));
        expect(dialog).toHaveTextContent("(1 / 2)");
        activeImg = within(dialog).getByTestId("diploma-modal-active-image");
        expect(decodeURIComponent(activeImg.getAttribute("src") ?? "")).toContain(
            "/images/college-graduation.webp"
        );
    });

    it("omits previous/next navigation for single-image education milestones", () => {
        render(
            <AboutSection
                repos={[]}
                certificates={certificatesData}
                workCompanies={workCompanies}
                education={educationHistory}
            />
        );

        const elementaryBtn = screen.getByRole("button", {
            name: /View Elementary School diploma 1/i,
        });
        fireEvent.click(elementaryBtn);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toBeInTheDocument();
        expect(dialog).toHaveTextContent("Elementary School");
        expect(dialog).toHaveTextContent("Elementary Certificate");

        const activeImg = within(dialog).getByTestId("diploma-modal-active-image");
        expect(decodeURIComponent(activeImg.getAttribute("src") ?? "")).toContain(
            "/images/elementary-certificate.webp"
        );
        expect(within(dialog).queryByRole("button", { name: "Previous image" })).not.toBeInTheDocument();
        expect(within(dialog).queryByRole("button", { name: "Next image" })).not.toBeInTheDocument();
    });
});
