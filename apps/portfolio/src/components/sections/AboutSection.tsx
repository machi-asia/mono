"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { Briefcase, Code, Award, GraduationCap, Maximize2 } from "lucide-react";
import Card from "../Card";
import Dialog from "../Dialog";
import type { Certificate, GitHubRepo, WorkCompany, Education } from "../../data/types";
import { calculateTotalExperience, formatExperience, formatExperienceLong } from "../../utils/experienceCalculator";

export interface AboutSectionProps {
    repos?: GitHubRepo[];
    certificates?: Certificate[];
    workCompanies?: WorkCompany[];
    education?: Education[];
}

interface SelectedDiploma {
    title: string;
    school: string;
    images: string[];
}

export default function AboutSection({
    repos = [],
    certificates = [],
    workCompanies = [],
    education = [],
}: AboutSectionProps = {}) {
    const [selectedDiploma, setSelectedDiploma] = useState<SelectedDiploma | null>(null);

    const { formattedExperience, formattedExperienceLong } = useMemo(() => {
        if (!workCompanies || workCompanies.length === 0) {
            return { formattedExperience: "0 mos", formattedExperienceLong: "0 months" };
        }
        const periods = workCompanies.map((company) => company.period);
        const { years, months } = calculateTotalExperience(periods);
        return {
            formattedExperience: formatExperience(years, months),
            formattedExperienceLong: formatExperienceLong(years, months),
        };
    }, [workCompanies]);

    const totalCertificates = useMemo(() => {
        return certificates.reduce((total, cert) => total + 1 + (cert.subCertificates?.length || 0), 0);
    }, [certificates]);

    return (
        <section
            id="about"
            className="section chapter-shade-abyss"
            style={{
                position: "relative",
                backgroundColor: "var(--shade-abyss, #08080b)",
                border: "none",
            }}
        >
            {/* Split Stage: Profile & Borderless Stats on Left, Education Timeline on Right */}
            <div className="sp-about-split-stage" style={{ position: "relative", zIndex: 2 }}>
                <div className="sp-about-pinned-col">
                    <div className="section-header-wrap" style={{ marginBottom: "0.75rem" }}>
                        <h2 className="section-title">
                            About <span className="gradient-text">Me</span>
                        </h2>
                    </div>

                    <div>
                        <p className="about-statement">
                            Architecting modern web applications and developer infrastructure with craft and precision.
                        </p>
                        <p className="about-text">
                            I&apos;m a passionate Full Stack Developer and software architect with over{" "}
                            <span suppressHydrationWarning>{formattedExperienceLong}</span> of experience building enterprise web applications, high-concurrency APIs, machine learning pipelines, and fluid reactive UI systems.
                        </p>
                    </div>

                    {/* Borderless Multi-Shade Stat Strip */}
                    <div
                        className="about-stats-grid"
                        style={{
                            border: "none",
                            backgroundColor: "transparent",
                            gap: "0.75rem",
                        }}
                    >
                        <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.2 }}>
                            <Card
                                className="about-stat-card"
                                style={{ backgroundColor: "var(--shade-carbon, #0c0c10)", border: "none", borderRadius: "6px" }}
                            >
                                <Briefcase className="about-stat-icon" />
                                <div className="about-stat-value" suppressHydrationWarning>{formattedExperience}</div>
                                <div className="about-stat-label">Experience</div>
                            </Card>
                        </motion.div>

                        <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.2 }}>
                            <Card
                                className="about-stat-card"
                                style={{ backgroundColor: "var(--shade-charcoal, #111116)", border: "none", borderRadius: "6px" }}
                            >
                                <Code className="about-stat-icon" />
                                <div className="about-stat-value">{repos.length > 0 ? `${repos.length}+` : "0"}</div>
                                <div className="about-stat-label">Projects</div>
                            </Card>
                        </motion.div>

                        <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.2 }}>
                            <Card
                                className="about-stat-card"
                                style={{ backgroundColor: "var(--shade-graphite, #17171d)", border: "none", borderRadius: "6px" }}
                            >
                                <Award className="about-stat-icon" />
                                <div className="about-stat-value">{totalCertificates > 0 ? `${totalCertificates}+` : "0"}</div>
                                <div className="about-stat-label">Certificates</div>
                            </Card>
                        </motion.div>
                    </div>
                </div>

                {/* Borderless Education & Credentials List */}
                <div className="sp-about-scroll-col">
                    <div
                        className="education-card"
                        style={{
                            border: "none",
                            background: "var(--shade-carbon, #0c0c10)",
                            padding: "1.75rem",
                            borderRadius: "8px",
                        }}
                    >
                        <div className="education-header" style={{ marginBottom: "1.5rem", borderBottom: "none" }}>
                            <h3 className="education-title" style={{ fontSize: "1.125rem" }}>
                                <GraduationCap className="education-icon" />
                                Education &amp; Credentials
                            </h3>
                        </div>

                        {education.length === 0 ? (
                            <p style={{ fontSize: "0.875rem", color: "var(--muted, #8e8e96)" }}>
                                Academic credentials updated dynamically.
                            </p>
                        ) : (
                            <div
                                className="education-list"
                                style={{
                                    position: "relative",
                                    gap: "0.75rem",
                                }}
                            >
                                {education.map((item, idx) => (
                                    <motion.div
                                        key={item.id}
                                        initial={{ opacity: 0.08, y: 10 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={{ once: true, amount: "some" }}
                                        transition={{ duration: 0.4, delay: idx * 0.05 }}
                                        className="education-item"
                                        style={{
                                            position: "relative",
                                            backgroundColor:
                                                idx % 2 === 0
                                                    ? "var(--shade-charcoal, #111116)"
                                                    : "var(--shade-graphite, #17171d)",
                                            border: "none",
                                            borderRadius: "6px",
                                            padding: "1.25rem",
                                        }}
                                    >
                                        {item.icon && (
                                            <div className="education-item-icon-wrapper">
                                                <div
                                                    className="education-item-icon"
                                                    style={{
                                                        WebkitMaskImage: `url(${item.icon})`,
                                                        maskImage: `url(${item.icon})`,
                                                    }}
                                                    aria-hidden="true"
                                                />
                                            </div>
                                        )}

                                        <div className="education-item-content">
                                            <div className="education-item-title">{item.degree}</div>
                                            <div className="education-item-subtitle">
                                                {item.school} • {item.period}
                                            </div>

                                            {item.diplomaImages && item.diplomaImages.length > 0 && (
                                                <div className="education-diploma-strip" style={{ marginTop: "1rem" }}>
                                                    {item.diplomaImages.map((imgSrc, imgIdx) => (
                                                        <button
                                                            key={imgIdx}
                                                            type="button"
                                                            className="education-diploma-thumb-wrap"
                                                            data-cursor="INSPECT"
                                                            aria-label={`View ${item.degree} diploma ${imgIdx + 1}`}
                                                            onClick={() =>
                                                                setSelectedDiploma({
                                                                    title: item.degree,
                                                                    school: item.school,
                                                                    images: item.diplomaImages || [],
                                                                })
                                                            }
                                                            style={{
                                                                border: "none",
                                                                padding: 0,
                                                            }}
                                                        >
                                                            <Image
                                                                src={imgSrc}
                                                                alt={`${item.degree} preview`}
                                                                fill
                                                                className="education-diploma-thumb-img"
                                                                sizes="96px"
                                                            />
                                                            <span className="education-diploma-overlay">
                                                                <Maximize2 size={12} />
                                                            </span>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </motion.div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Interactive Diploma Inspection Dialog */}
            <Dialog
                open={selectedDiploma !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedDiploma(null);
                }}
                className="diploma-preview-dialog"
            >
                {selectedDiploma && (
                    <div className="diploma-modal-content">
                        <div className="diploma-modal-header">
                            <h3 className="diploma-modal-title">{selectedDiploma.title}</h3>
                            <p className="diploma-modal-subtitle">{selectedDiploma.school}</p>
                        </div>
                        <div className="diploma-modal-gallery">
                            {selectedDiploma.images.map((imgSrc, idx) => (
                                <div key={idx} className="diploma-modal-image-wrap">
                                    <Image
                                        src={imgSrc}
                                        alt={selectedDiploma.title}
                                        fill
                                        className="diploma-modal-image"
                                        sizes="(max-width: 768px) 100vw, 800px"
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </Dialog>
        </section>
    );
}
