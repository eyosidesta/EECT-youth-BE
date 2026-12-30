// Made-up events and retreats for trying the site out. Used only by seed.ts.
import { randomUUID } from "node:crypto";
import type { FormField } from "./schema.js";

const f = (label: string, type: FormField["type"], required = true, options: string[] = []): FormField => ({ id: randomUUID(), label, type, required, options });

export const DINNER_FORM = [
  f("Full name", "text"), f("Email", "email"), f("Phone", "phone", false),
  f("Number of guests (including you)", "number"),
  f("Dietary needs", "checkbox", false, ["Vegetarian", "Fasting (ጾም) food", "Gluten-free", "Nut allergy"]),
  f("Can you help with setup or serving?", "radio", false, ["Yes", "No"]),
];

export const RETREAT_FORM = [
  f("Full name", "text"), f("Email", "email"), f("Phone", "phone"), f("Age", "number"),
  f("Group", "radio", true, ["Youth (13–18)", "Young Adults (18–30)"]),
  f("Parent / guardian name (if under 18)", "text", false),
  f("Parent / guardian phone (if under 18)", "phone", false),
  f("Emergency contact (name & phone)", "text"),
  f("T-shirt size", "select", true, ["XS", "S", "M", "L", "XL", "XXL"]),
  f("Allergies or medical needs", "textarea", false),
  f("I need a ride", "radio", true, ["Yes", "No"]),
];

export const SAMPLE_RETREATS = [
  {
    year: 2026,
    title: "Summer Retreat 2026",
    theme: "Rooted",
    verse: "“So then, just as you received Christ Jesus as Lord, continue to live your lives in him, rooted and built up in him.” Colossians 2:6–7",
    dates: "July 24 – 26, 2026",
    location: "Camp name, Ontario",
    attendees: 85,
    summary: "Three days by the lake with worship under the stars, powerful teaching on being rooted in Christ, small groups, sports and a lot of laughter. Twelve young people gave their lives to Jesus and nine were baptized on the last morning.",
    guests: [
      { name: "Guest Speaker", role: "Main speaker", photo: "" },
      { name: "Guest Worship Leader", role: "Worship", photo: "" },
      { name: "Guest Pastor", role: "Q&A panel", photo: "" },
    ],
    highlights: ["Lakeside worship night", "12 salvations & 9 baptisms", "Youth vs. leaders soccer match", "Testimony night"],
    testimonies: [
      { quote: "I came not knowing anyone and left with a family. The worship night changed something in me.", name: "Retreat attendee" },
      { quote: "The teaching on being rooted helped me understand what it really means to follow Jesus.", name: "Retreat attendee" },
    ],
    photos: [
      { src: "", caption: "Worship night" }, { src: "", caption: "Group photo" }, { src: "", caption: "Baptisms" },
      { src: "", caption: "Small groups" }, { src: "", caption: "Soccer match" }, { src: "", caption: "Campfire" },
    ],
    videos: [{ url: "", youtube: "", title: "Retreat recap video" }],
  },
  {
    year: 2025,
    title: "Winter Retreat 2025",
    theme: "Set Apart",
    verse: "“But you are a chosen people, a royal priesthood, a holy nation, God’s special possession.” 1 Peter 2:9",
    dates: "February 14 – 16, 2025",
    location: "Retreat centre, Ontario",
    attendees: 60,
    summary: "A weekend in the snow focused on identity in Christ and living set apart in school, work and online. Late-night prayer, skating, and our first retreat with a full Amharic worship night.",
    guests: [
      { name: "Guest Speaker", role: "Main speaker", photo: "" },
      { name: "Guest Speaker", role: "Workshop: faith & social media", photo: "" },
    ],
    highlights: ["Amharic worship night", "Workshop on faith & social media", "Skating & snow games"],
    testimonies: [{ quote: "I finally understood that my identity is in Christ, not in what people think of me.", name: "Retreat attendee" }],
    photos: [{ src: "", caption: "Worship" }, { src: "", caption: "Snow games" }, { src: "", caption: "Group photo" }, { src: "", caption: "Prayer night" }],
    videos: [{ url: "", youtube: "", title: "Highlights" }],
  },
];
