# KYSA
### The Intelligent Operating System for Modern Pharmacies

**Simplifying pharmacy operations. Preventing losses. Empowering pharmacists.**

KYSA is an intelligent, automation-driven pharmacy management platform designed to help independent pharmacies and medical stores manage their daily operations more efficiently.

From inventory management and billing to expiry-loss prevention, medicine identification, prescription assistance and demand forecasting, KYSA brings essential pharmacy workflows together in one unified platform.

Our vision is to move pharmacies beyond traditional record-keeping software towards proactive, intelligent operations.

<img width="1672" height="941" alt="image" src="https://github.com/user-attachments/assets/539b19e9-21ac-4608-b7d9-a95a1912732d" />

---

## Overview

Pharmacies deal with several operational challenges every day:

- Managing large medicine inventories and multiple batches.
- Tracking medicine expiry dates and preventing financial losses.
- Identifying medicines when packaging or labels are damaged.
- Understanding difficult-to-read handwritten prescriptions.
- Preventing recurring stockouts and maintaining product availability.
- Processing purchase invoices and managing suppliers.
- Monitoring revenue, expenses and profitability.
- Handling repetitive tasks when staff availability is limited.

Traditional pharmacy software often focuses primarily on recording transactions. KYSA aims to go further by helping pharmacy owners identify problems, understand their business and take timely action.

---

## Core Features

### 1. Intelligent Pharmacy Dashboard
A unified workspace providing an overview of pharmacy operations.

- Daily sales and business performance.
- Inventory and stock overview.
- Low-stock and out-of-stock alerts.
- Expiry monitoring.
- Pending purchase and supplier information.
- Important operational notifications.

### 2. Medicine Inventory Management
Manage medicines with detailed, batch-wise inventory tracking.

- Medicine name, brand and composition.
- Manufacturer and supplier details.
- Batch number and expiry date.
- Manufacturing date and purchase price.
- Selling price and MRP.
- GST and HSN information.
- Available quantity and reorder thresholds.
- Barcode-based medicine lookup.
- Stock movement history.

### 3. Smart Billing and Point of Sale
Simplify medicine billing and customer transactions.

- Fast medicine search and barcode scanning.
- Cart and quantity management.
- Batch selection and stock validation.
- GST and discount calculations.
- Multiple payment methods.
- Invoice generation.
- PDF export and printing.
- Sales history and invoice retrieval.

### 4. Prescription Handwriting Translator
An AI-assisted feature designed to help pharmacists interpret difficult handwritten prescriptions.

- Capture prescriptions using a device camera.
- Upload prescription images.
- Extract readable prescription information using OCR.
- Present extracted medicine names and instructions.
- Translate medical terminology into simpler language.
- Highlight uncertain or unreadable fields.
- Allow pharmacist corrections and verification.

**Safety principle:** KYSA does not independently prescribe medicines, diagnose conditions or guess unclear medicine names and dosage instructions. Uncertain prescriptions require verification by the pharmacist and, where necessary, the prescribing doctor.

### 5. KYSA Medicine Finder
A camera-powered medicine identification assistance feature.

When a medicine strip or package is damaged and its name is partially missing, KYSA helps identify possible catalogue matches using visible information.

- Scan medicine packaging using a camera.
- Extract visible text through OCR.
- Identify available composition and strength information.
- Search the pharmacy's medicine catalogue.
- Compare active ingredients, strength and dosage form.
- Display possible matches and mismatch details.
- Show catalogue availability and batch information.

**Safety principle:** Similar composition does not automatically mean medicines are interchangeable. Every identification must be verified by an authorised pharmacist before dispensing.

### 6. Expiry Loss Intelligence
Help pharmacies monitor and reduce financial losses associated with expired medicines.

- Batch-wise expiry tracking.
- Upcoming expiry alerts.
- Expired inventory reports.
- Value of expired inventory written off.
- Medicine-wise expiry loss analysis.
- Monthly expiry-loss trends.
- Supplier return and recovery tracking.
- Potential expiry exposure monitoring.

KYSA distinguishes estimated inventory at risk from actual verified write-offs and recovered supplier credits.

### 7. Stockout Frequency Analytics
Understand how frequently medicines become unavailable.

- Total stockout incidents.
- Medicine-wise stockout history.
- Frequently unavailable medicines.
- Monthly stockout trends.
- Stockout duration tracking where data is available.
- Reorder recommendations.
- Historical demand analysis.

### 8. Invoice OCR and Purchase Assistance
Reduce manual work when recording wholesale medicine purchases.

- Upload purchase invoices as images or PDFs.
- Extract invoice and supplier information.
- Identify medicine names, quantities, rates and batch details.
- Extract expiry dates and applicable tax information.
- Match invoice items with the medicine catalogue.
- Highlight uncertain or unmatched fields.
- Detect potential duplicate invoices.
- Allow authorised verification before recording purchases and updating stock.

### 9. Demand Forecasting
Use historical pharmacy data to support better inventory decisions.

- Analyse historical medicine sales.
- Estimate future demand.
- Consider available stock and pending purchases.
- Account for supplier lead times.
- Identify medicines at risk of running out.
- Generate suggested reorder quantities.
- Track forecast accuracy over time.

Forecasts are estimates and should be evaluated against actual sales and inventory data.

### 10. Money Saver
Help pharmacy owners identify potential financial leakage.

- Detect inventory approaching expiry.
- Identify slow-moving and dead stock.
- Highlight recurring stockout patterns.
- Analyse purchase-price history.
- Identify potential supplier recovery opportunities.
- Generate actionable loss-prevention recommendations.

### 11. KYSA AutoPilot
An automation layer designed to reduce repetitive pharmacy management tasks.

Examples include:

- Scheduled expiry monitoring.
- Automatic low-stock checks.
- Daily business summaries.
- Stockout alerts.
- Purchase-list preparation.
- Supplier follow-up reminders.
- Actionable operational tasks.

Consequential actions such as placing orders, making payments and changing prices require authorised human approval.

### 12. Voice Assistant
A natural-language interface for interacting with pharmacy information.

Example requests:

- "What were today's total sales?"
- "Which medicines are expiring soon?"
- "Show me medicines that are out of stock."
- "Prepare a purchase list."
- "How much inventory value was written off?"

The assistant should access verified pharmacy data through authenticated backend functions and must not execute arbitrary database queries.

---

## What Makes KYSA Different?

KYSA is designed around a proactive pharmacy-management approach.

| Traditional workflow | KYSA approach |
|---|---|
| Manually check expiry dates | Automated expiry monitoring |
| Discover stockouts after they happen | Track stockout incidents and support forecasting |
| Manually enter purchase invoices | OCR-assisted invoice processing |
| Search medicine names manually | Camera-assisted medicine identification |
| Read difficult prescriptions manually | OCR-assisted prescription interpretation |
| Review business records separately | Unified operational analytics |
| Repeat routine management tasks | Configurable automation and approval workflows |

The objective is not simply to digitise pharmacy operations, but to help pharmacies make better operational decisions.

---

## Technology Stack

KYSA is designed around a modern web application architecture.

| Layer | Technology |
|---|---|
| Frontend | React.js |
| Build Tool | Vite |
| Programming Language | JavaScript |
| Styling | Tailwind CSS |
| Animations | Framer Motion |
| Backend | Node.js, Express.js |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File Storage | Supabase Storage |
| AI Language Features | Groq API |
| Data Visualisation | Recharts |
| Deployment | Vercel and suitable backend hosting |
| Version Control | Git and GitHub |

OCR, camera processing, scheduled automation and forecasting may use specialised services and backend components as the product develops.

---

## System Architecture

```text
                  KYSA APPLICATION
                         |
          +--------------+--------------+
          |                             |
      FRONTEND                       BACKEND
   React + Vite                  Node.js + Express
          |                             |
          +--------------+--------------+
                         |
                  SUPABASE PLATFORM
                         |
          +--------------+--------------+
          |              |              |
       Database       Authentication    Storage
      PostgreSQL         Auth          Documents
          |
   +------+------+------+------+------+
   |      |      |      |      |      |
Inventory Billing OCR  AI   Analytics Automation
   |      |      |      |      |      |
   +------+------+------+------+------+
                         |
                KYSA COMMAND CENTER
                         |
             Alerts, Insights and Actions
```

---

## Security and Data Protection

KYSA is intended to handle sensitive pharmacy business information and prescription-related data responsibly.

Security principles include:

- Secure authentication and authorisation.
- Pharmacy-level data isolation.
- Supabase Row Level Security (RLS).
- Server-side protection of privileged credentials.
- Secure document and image storage.
- Role-based access for pharmacy staff.
- Audit logs for important actions.
- Validation of AI and OCR outputs.
- Human approval for consequential operations.

Prescription images and related information should be handled with appropriate access controls and retention policies.

---

## Project Structure

The project is organised around a modular application architecture.

```text
KYSA/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── modules/
│   │   ├── layouts/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── utils/
│   │   └── assets/
│   └── package.json
│
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── middleware/
│   │   ├── automation/
│   │   └── utils/
│   └── package.json
│
├── supabase/
│   ├── migrations/
│   └── functions/
│
├── docs/
│
└── README.md
```

*The structure above illustrates the intended organisation. Actual folders may differ depending on the current implementation.*

---

## Getting Started

### Prerequisites

Install the following:

- Node.js (LTS recommended).
- npm.
- Git.
- A Supabase account and project.

### 1. Clone the repository

```bash
git clone YOUR_REPOSITORY_URL
cd KYSA
```

### 2. Install dependencies

Install frontend dependencies:

```bash
cd frontend
npm install
```

Install backend dependencies if the backend is maintained separately:

```bash
cd ../backend
npm install
```

### 3. Configure environment variables

Create environment files based on the project's configuration.

Example frontend variables:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Example backend variables:

```env
PORT=5000
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
GROQ_API_KEY=your_groq_api_key
```

Use the actual environment-variable names expected by the application. Never commit secret keys or service-role credentials to GitHub.

### 4. Start the application

Frontend:

```bash
cd frontend
npm run dev
```

Backend:

```bash
cd backend
npm run dev
```

Use the scripts defined in each package.json. Apply the required Supabase migrations before using database-dependent features.

---

## Development Roadmap

| Phase | Focus |
|---|---|
| Phase 1 | Core pharmacy operations, inventory and billing |
| Phase 2 | Prescription Translator and Medicine Finder |
| Phase 3 | Invoice OCR and purchase automation |
| Phase 4 | Expiry Loss and Money Saver |
| Phase 5 | Demand Forecasting and Stockout Analytics |
| Phase 6 | AutoPilot and Voice Assistant |
| Phase 7 | Security, testing and production readiness |

The roadmap represents planned development priorities, not a claim that every feature is already production-ready.

---

## Product Principles

KYSA is being built around five principles:

1. **Simplicity:** Pharmacy staff should be able to use the system without unnecessary complexity.
2. **Accuracy:** Inventory, billing and financial calculations must rely on validated data.
3. **Automation:** Routine monitoring and repetitive tasks should require less manual effort.
4. **Safety:** AI assists pharmacists but does not replace professional judgement.
5. **Transparency:** Every important recommendation should explain its reasoning and allow human verification.

---

## Project Status

KYSA is under development.

Features and integrations are being developed incrementally. Availability, accuracy and production readiness depend on implementation, testing and validation of the relevant modules.

---

## Vision

**A pharmacy owner should not have to spend the entire day managing software. KYSA should monitor routine operations, identify potential problems and prepare the next action — while the pharmacist and owner remain in control.**

KYSA aims to make pharmacy management more intelligent, efficient and proactive.

---

**KYSA — The Operating System for Modern Pharmacies.**
