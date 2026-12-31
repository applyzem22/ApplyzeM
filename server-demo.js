
const express = require("express");
const multer = require("multer");
const mammoth = require("mammoth");
const pdfParse = require("pdf-parse");

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }
    });

    app.use(express.json());
    app.use(express.static(__dirname));

    app.get("/api/health", (req, res) => {
      res.json({ status: "ok", service: "ApplyzeM API" });
      });

      function demoAnalysis(text) {
        const skills = [
            "Excel", "Advanced Excel", "SQL", "Python",
                "Power BI", "Data Entry", "Communication",
                    "Microsoft Word", "Inventory Management",
                        "Data Analysis", "Java", "Google Sheets"
                          ];

                            const lower = text.toLowerCase();
                              const found = skills.filter(skill =>
                                  lower.includes(skill.toLowerCase())
                                    );

                                      return `APPLYZEM - FREE DEMO RESUME REVIEW

                                      This is a basic keyword-based demo, not a real AI assessment.

                                      1. SKILLS DETECTED
                                      ${found.length ? found.join(", ") : "No common skills detected."}

                                      2. EDUCATION
                                      ${/bachelor|master|degree|graduate|b\.a|m\.a|education/i.test(text)
                                      ? "Education-related information detected."
                                      : "Please clearly mention your education details."}

                                      3. EXPERIENCE
                                      ${/experience|worked|employment|internship/i.test(text)
                                      ? "Experience-related information detected."
                                      : "Please clearly mention your work experience."}

                                      4. IMPROVEMENT SUGGESTIONS
                                      - Use clear education and experience headings.
                                      - Add measurable achievements.
                                      - Mention relevant technical skills.
                                      - Keep dates and job titles consistent.
                                      - Use professional bullet points.

                                      Resume text extracted: ${text.length} characters.`;
                                      }

                                      app.post("/api/analyze-resume", upload.single("resume"), async (req, res) => {
                                        try {
                                            if (!req.file) {
                                                  return res.status(400).json({ error: "Please upload a resume." });
                                                      }

                                                          const name = req.file.originalname.toLowerCase();
                                                              let resumeText = "";

                                                                  if (name.endsWith(".pdf")) {
                                                                        const result = await pdfParse(req.file.buffer);
                                                                              resumeText = result.text;
                                                                                  } else if (name.endsWith(".docx")) {
                                                                                        const result = await mammoth.extractRawText({
                                                                                                buffer: req.file.buffer
                                                                                                      });
                                                                                                            resumeText = result.value;
                                                                                                                } else {
                                                                                                                      return res.status(400).json({
                                                                                                                              error: "Only PDF and DOCX files are supported."
                                                                                                                                    });
                                                                                                                                        }

                                                                                                                                            if (!resumeText.trim()) {
                                                                                                                                                  return res.status(400).json({
                                                                                                                                                          error: "Could not extract resume text."
                                                                                                                                                                });
                                                                                                                                                                    }

                                                                                                                                                                        return res.json({
                                                                                                                                                                              analysis: demoAnalysis(resumeText),
                                                                                                                                                                                    mode: "DEMO"
                                                                                                                                                                                        });

                                                                                                                                                                                          } catch (error) {
                                                                                                                                                                                              console.error(error);
                                                                                                                                                                                                  return res.status(500).json({
                                                                                                                                                                                                        error: "Resume processing failed."
                                                                                                                                                                                                            });
                                                                                                                                                                                                              }
                                                                                                                                                                                                              });

                                                                                                                                                                                                              const PORT = process.env.PORT || 3000;

                                                                                                                                                                                                              app.listen(PORT, () => {
                                                                                                                                                                                                                console.log("ApplyzeM server is running on port " + PORT);
                                                                                                                                                                                                                });
                                                                                                                                                                                                                