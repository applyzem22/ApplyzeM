
const express = require("express");
const multer = require("multer");
const mammoth = require("mammoth");
const pdfParse = require("pdf-parse");
const path = require("path");

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }
    });

    app.use(express.json({ limit: "1mb" }));
    app.use(express.static(__dirname));

    const SKILLS = [
      "Advanced Excel", "Excel", "SQL", "Python", "Power BI",
        "Data Entry", "Communication", "Microsoft Word",
          "Inventory Management", "Data Analysis", "Java",
            "Google Sheets", "MIS Reporting", "VLOOKUP",
              "Pivot Tables", "HTML", "CSS", "JavaScript",
                "Customer Support", "Typing"
                ];

                function demoAnalysis(text, preferredRole = "") {
                  const lower = text.toLowerCase();
                    const skills = SKILLS.filter(skill =>
                        lower.includes(skill.toLowerCase())
                          );

                            const education =
                                /bachelor|master|degree|graduate|b\.a|m\.a|education|university|college/i.test(text);

                                  const experience =
                                      /experience|worked|employment|internship|responsibilit|job title/i.test(text);

                                        const projects =
                                            /project|achievement|implemented|developed|managed|improved/i.test(text);

                                              const sections = [
                                                  { name: "Contact details", ok: /@|phone|mobile|\+91/i.test(text) },
                                                      { name: "Education", ok: education },
                                                          { name: "Experience", ok: experience },
                                                              { name: "Skills", ok: skills.length >= 2 },
                                                                  { name: "Achievements", ok: projects }
                                                                    ];

                                                                      const score = Math.min(
                                                                          96,
                                                                              Math.max(30, 35 + skills.length * 4 +
                                                                                    (education ? 8 : 0) +
                                                                                          (experience ? 8 : 0) +
                                                                                                (projects ? 5 : 0))
                                                                                                  );

                                                                                                    const suggestions = [];

                                                                                                      if (!education) suggestions.push(
                                                                                                          "Add a clearly labelled Education section with qualification, institution and year."
                                                                                                            );

                                                                                                              if (!experience) suggestions.push(
                                                                                                                  "Add work experience, internships or relevant volunteering with dates and responsibilities."
                                                                                                                    );

                                                                                                                      if (skills.length < 4) suggestions.push(
                                                                                                                          "Add relevant skills you genuinely have, using the wording from your target job description."
                                                                                                                            );

                                                                                                                              if (!projects) suggestions.push(
                                                                                                                                  "Include measurable achievements or projects. Explain the result, not only the task."
                                                                                                                                    );

                                                                                                                                      suggestions.push(
                                                                                                                                          "Use concise bullet points, consistent dates and clear section headings."
                                                                                                                                            );

                                                                                                                                              if (preferredRole) suggestions.push(
                                                                                                                                                  `Tailor the summary and skills section towards the "${preferredRole}" role.`
                                                                                                                                                    );

                                                                                                                                                      return {
                                                                                                                                                          mode: "FREE-DEMO",
                                                                                                                                                              score,
                                                                                                                                                                  skills,
                                                                                                                                                                      sections,
                                                                                                                                                                          suggestions: suggestions.slice(0, 6),
                                                                                                                                                                              educationDetected: education,
                                                                                                                                                                                  experienceDetected: experience,
                                                                                                                                                                                      charactersExtracted: text.length,
                                                                                                                                                                                          disclaimer: "Free rule-based resume review. This is not generative AI, a hiring prediction or a professional assessment."
                                                                                                                                                                                            };
                                                                                                                                                                                            }

                                                                                                                                                                                            app.get("/api/health", (_req, res) => {
                                                                                                                                                                                              res.json({ status: "ok", service: "ApplyzeM Free MVP" });
                                                                                                                                                                                              });

                                                                                                                                                                                              app.get("/api/config", (_req, res) => {
                                                                                                                                                                                                res.json({
                                                                                                                                                                                                    aiAvailable: false,
                                                                                                                                                                                                        liveJobsAvailable: false,
                                                                                                                                                                                                            mode: "FREE-DEMO",
                                                                                                                                                                                                                message: "Free mode is active. No paid API key or external job-provider credentials are required."
                                                                                                                                                                                                                  });
                                                                                                                                                                                                                  });

                                                                                                                                                                                                                  app.post("/api/analyze-resume", upload.single("resume"), async (req, res) => {
                                                                                                                                                                                                                    try {
                                                                                                                                                                                                                        if (!req.file) {
                                                                                                                                                                                                                              return res.status(400).json({ error: "Please upload a resume." });
                                                                                                                                                                                                                                  }

                                                                                                                                                                                                                                      const name = req.file.originalname.toLowerCase();
                                                                                                                                                                                                                                          let resumeText = "";

                                                                                                                                                                                                                                              if (name.endsWith(".pdf")) {
                                                                                                                                                                                                                                                    const result = await pdfParse(req.file.buffer);
                                                                                                                                                                                                                                                          resumeText = result.text || "";
                                                                                                                                                                                                                                                              } else if (name.endsWith(".docx")) {
                                                                                                                                                                                                                                                                    const result = await mammoth.extractRawText({
                                                                                                                                                                                                                                                                            buffer: req.file.buffer
                                                                                                                                                                                                                                                                                  });
                                                                                                                                                                                                                                                                                        resumeText = result.value || "";
                                                                                                                                                                                                                                                                                            } else {
                                                                                                                                                                                                                                                                                                  return res.status(400).json({
                                                                                                                                                                                                                                                                                                          error: "Only PDF and DOCX files are supported."
                                                                                                                                                                                                                                                                                                                });
                                                                                                                                                                                                                                                                                                                    }

                                                                                                                                                                                                                                                                                                                        if (!resumeText.trim()) {
                                                                                                                                                                                                                                                                                                                              return res.status(400).json({
                                                                                                                                                                                                                                                                                                                                      error: "Could not extract text. The file may be scanned or image-only."
                                                                                                                                                                                                                                                                                                                                            });
                                                                                                                                                                                                                                                                                                                                                }

                                                                                                                                                                                                                                                                                                                                                    const analysis = demoAnalysis(
                                                                                                                                                                                                                                                                                                                                                          resumeText,
                                                                                                                                                                                                                                                                                                                                                                String(req.body.preferredRole || "").slice(0, 100)
                                                                                                                                                                                                                                                                                                                                                                    );

                                                                                                                                                                                                                                                                                                                                                                        return res.json({ analysis, mode: analysis.mode });
                                                                                                                                                                                                                                                                                                                                                                          } catch (error) {
                                                                                                                                                                                                                                                                                                                                                                              console.error("Resume processing error:", error.message);
                                                                                                                                                                                                                                                                                                                                                                                  return res.status(500).json({
                                                                                                                                                                                                                                                                                                                                                                                        error: "Resume processing failed. Please try another PDF or DOCX file."
                                                                                                                                                                                                                                                                                                                                                                                            });
                                                                                                                                                                                                                                                                                                                                                                                              }
                                                                                                                                                                                                                                                                                                                                                                                              });

                                                                                                                                                                                                                                                                                                                                                                                              app.get("/api/jobs/search", (_req, res) => {
                                                                                                                                                                                                                                                                                                                                                                                                res.status(503).json({
                                                                                                                                                                                                                                                                                                                                                                                                    providerConfigured: false,
                                                                                                                                                                                                                                                                                                                                                                                                        error: "Live job search is not enabled in the free MVP. Showing clearly labelled sample roles instead."
                                                                                                                                                                                                                                                                                                                                                                                                          });
                                                                                                                                                                                                                                                                                                                                                                                                          });

                                                                                                                                                                                                                                                                                                                                                                                                          const PORT = process.env.PORT || 3000;

                                                                                                                                                                                                                                                                                                                                                                                                          app.listen(PORT, () => {
                                                                                                                                                                                                                                                                                                                                                                                                            console.log(`ApplyzeM Free MVP is running on port ${PORT}`);
                                                                                                                                                                                                                                                                                                                                                                                                            });


                                                                                                                                                                                                                                                                                                                                                                                                          