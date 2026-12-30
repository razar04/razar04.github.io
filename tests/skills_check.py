"""Which skills an ad is tagged with, mostly the ways a word could be mistaken for one. Run by skills.test.js."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import skills  # noqa: E402


def found(text, title="", company=""):
    return {skills.IDS[n] for n in skills.read(title, text, company)}


# every id once, and every rule's trigger is a single word the reader can see in an ad
assert len(set(skills.IDS)) == len(skills.IDS), "a skill id is used twice"
for id, name, group, rules in skills.S:
    for trigger, pattern in rules:
        assert skills.WORD.fullmatch(trigger), (id, trigger)

# Short words that also mean other things.
for said in ("Join our R&D team.", "Toys R Us is hiring.", "Section R. Smith reports.", "A strong R-squared value.", "Level R, grade 4."):
    assert "r" not in found(said), said
for said in ("Experience with Python, R, and SQL.", "Proficiency in R or Python.", "R programming is a plus.", "We work in RStudio.", "SAS/R/Stata."):
    assert "r" in found(said), said

for said in ("Own our go-to-market plan.", "We go live in May.", "Ready, set, go.", "Go above and beyond, and go fast."):
    assert "go" not in found(said), said
for said in ("Services written in Go.", "Experience with Java, Go, or Rust.", "Golang experience required."):
    assert "go" in found(said), said

for said in ("Manage BI claims and bodily injury files.", "This is a bi-weekly, bi-lingual role.", "Reviews are held BI-weekly."):
    assert "business-intelligence" not in found(said), said
assert "business-intelligence" in found("Build BI dashboards for the finance team.")
assert "power-bi" in found("Reporting in Power BI.") and "power-bi" not in found("A powerful bias for action.")

for said in ("Please apply ASAP.", "Trees lose sap in spring.", "Prepare statements under Statutory Accounting Principles (SAP).",
             "Students must keep Satisfactory Academic Progress (SAP).", "Knowledge of GAAP and SAP reporting for insurers; statutory accounting."):
    assert "sap" not in found(said), said
for said in ("Experience with SAP and Oracle.", "Run our SAP S/4HANA rollout.", "Statutory accounting principles apply; our ledger is SAP ERP."):
    assert "sap" in found(said), said

for said in ("You will excel in a fast-paced environment.", "Come excel with us.", "Excel at building relationships.", "The drive to excel.", "Learn, grow and excel."):
    assert "excel" not in found(said), said
for said in ("Advanced Excel skills.", "Proficient in Microsoft Excel.", "Tools: SQL, Excel, Tableau.", "Comfortable with PowerPoint and Excel.", "Excel modeling and VLOOKUP."):
    assert "excel" in found(said), said

for said, id in (("A spark of innovation drives us; Spring is our busiest season.", "spark"), ("Our busiest season is Spring.", "spring"),
                 ("Manage HVAC airflow and ductwork.", "airflow"), ("Measure the signal amplitude.", "amplitude"),
                 ("Studies follow ICH and GCP guidelines.", "gcp"), ("We act with swift decisions.", "swift"),
                 ("We react quickly to customers.", "react"), ("At the confluence of art and science.", "confluence"),
                 ("An 8-hour workday.", "workday"), ("Create your Workday account to apply through Workday.", "workday"),
                 ("Our agile team moves fast on a lean budget.", "agile"), ("Our agile team moves fast on a lean budget.", "lean"),
                 ("Ms. Jenkins leads the team.", "jenkins"), ("Lower your CPA and CPM across campaigns.", "cpa"), ("An LLM degree in law is welcome.", "gen-ai"),
                 ("Prevent rust and corrosion.", "rust"), ("Use an electron microscope (SEM).", "paid-search"), ("Enroll in DBT therapy groups.", "dbt")):
    assert id not in found(said), (id, said)
for said, id in (("Apache Spark and PySpark jobs.", "spark"), ("Java and Spring Boot services.", "spring"), ("Orchestrate with Airflow and dbt.", "airflow"),
                 ("Mixpanel or Amplitude for analysis.", "amplitude"), ("Deploy on AWS, Azure, or GCP.", "gcp"), ("Google Cloud Platform.", "gcp"),
                 ("Swift and Objective-C.", "swift"), ("React.js and TypeScript.", "react"), ("Document in Jira and Confluence.", "confluence"),
                 ("Experience with Workday HCM.", "workday"), ("We run Scrum ceremonies.", "agile"), ("Lean Six Sigma Green Belt.", "lean"),
                 ("Jenkins CI/CD pipelines.", "jenkins"), ("CPA preferred.", "cpa"), ("Ship LLM-powered features.", "gen-ai"), ("Run A/B tests weekly.", "ab-testing"),
                 ("Models in dbt and Snowflake.", "dbt"), ("Paid search and SEO/SEM.", "paid-search"), ("Own S/4HANA configuration.", "sap")):
    assert id in found(said), (id, said)

# Special Access Program, and an employer's own product in its own ads.
for said in ("Obtain and maintain Special Access Program (SAP) clearance.", "Supports Collateral, SCI and SAP programs.",
             "Active SAP access and TS/SCI required; SAP systems are accredited under JSIG.", "CLEARANCE TYPE: SAP",
             "Ability to obtain and maintain Special Program Access (SAP).", "Must be able to obtain SAP."):
    assert "sap" not in found(said), said
assert "sap" in found("Special Access Program (SAP) work. Our ledger is SAP S/4HANA.")
assert found("Join Salesforce. We are Salesforce.", "Recruiter", "Salesforce") == set()
assert found("Join Salesforce.", "Salesforce Administrator", "Salesforce") == {"salesforce"}
assert found("Join Salesforce.", "Recruiter", "Acme Co") == {"salesforce"}
assert "aws" not in found("Amazon Web Services is hiring.", "Recruiter", "Amazon") and "sql" in found("SQL needed.", "Analyst", "Amazon")

# Words doing another job in the sentence.
assert "business-intelligence" not in found("Collect and communicate business intelligence gathered on visits.")
assert "business-intelligence" in found("5 years in business intelligence or analytics.")
assert "workday" not in found("Acme and Workday Privacy Policies apply.")
assert "audit" not in found("Receiving, auditing, and stocking parts.") and "audit" in found("Experience in auditing is required.")

# The title counts as the ad's own words, and nothing is tagged that the ad does not say.
assert found("", "Senior Salesforce Administrator") == {"salesforce"}
assert found("We make great coffee.", "Product Manager") == set()

# A skill far down a long ad is still found, and a common word early on does not use up the looking.
long = "We go. " * 400 + "Requirements: services written in Go and SQL."
assert {"go", "sql"} <= found(long), found(long)

# Numbers are the positions in the list, lowest first.
got = skills.read("", "Tableau, SQL and Python.")
assert got == sorted(got) and [skills.IDS[n] for n in got] == ["sql", "python", "tableau"], got
listed = skills.listing({skills.NUMBER["sql"]: 3})
assert listed[skills.NUMBER["sql"]] == {"id": "sql", "name": "SQL", "group": "Data & analytics", "also": [], "n": 3}
# Abbreviations another trade uses, in the wording found in real ads.
for said, id in (("AWS Certified Welding Inspector (CWI) with D1.1 experience.", "aws"), ("Comply with ISO 9001 and AWS D1.1 weld standards.", "aws"),
                 ("American Welding Society (AWS) certification.", "aws"),
                 ("Partial hospitalization (PHP) and intensive outpatient programs (IOP).", "php"), ("Refer to the PHP and IOP programs.", "php"),
                 ("The PHP Group owns this hotel.", "php"),
                 ("The SAS provides individual substance abuse therapy.", "sas"), ("Storage protocols: SATA, SAS, PCIe and NVMe.", "sas"),
                 ("Evidence-based models such as CBT, DBT and MI.", "dbt"), ("Training in Dialectical Behavior Therapy (DBT).", "dbt"),
                 ("CBT with exposure/ERP, PMT, DBT and ACT.", "erp"), ("Use ERP for OCD.", "erp"), ("Maintain the Emergency Response Plan (ERP).", "erp"),
                 ("Third party approval agencies (UL, NSF, ETL).", "etl"), ("Keep the product ETL listed.", "etl"),
                 ("Division: CRM Cardiac Rhythm Management.", "crm"), ("Certified Records Manager (CRM) preferred.", "crm"),
                 ("The Cardiac Rhythm Management (CRM) portfolio delivers therapies.", "crm"), ("Five years in EP and pacemaker sales, CRM preferred.", "crm"),
                 ("JD and LLM opportunities are open.", "gen-ai"), ("CPA, MST, JD/LLM in Taxation.", "gen-ai"),
                 ("Good Clinical Practice (GCP, including ICH E6) on cloud systems.", "gcp"),
                 ("Apply at https://example.com/v4/ats/web.php/jobs to join our web team.", "php"), ("See www.example.com/sql/aws for details.", "sql"),
                 ("Coordinate emergency response procedures (ERP).", "erp"), ("Five years of EP or CRM sales experience.", "crm"),
                 ("Meets departmental quality assurance standards.", "qa"), ("Ask questions in the Q&A.", "qa"), ("You will sit beside the QA team.", "qa"), ("Our office is in Doha, QA.", "qa")):
    assert id not in found(said), (id, said)
for said, id in (("Build services on AWS.", "aws"), ("Software for welding robots, deployed to AWS cloud.", "aws"), ("Amazon Web Services experience.", "aws"),
                 ("PHP and MySQL development with Laravel.", "php"), ("Senior PHP Developer wanted.", "php"), ("Languages: Java/PHP, and web work.", "php"),
                 ("Statistical analysis in SAS or SPSS.", "sas"), ("Python, R, or SAS.", "sas"),
                 ("Transform data with dbt and SQL.", "dbt"), ("Healthcare analytics: Snowflake, dbt and clinical reporting.", "dbt"),
                 ("Exposure to ERP systems such as SAP or Oracle.", "erp"), ("Experience with ETL processes and APIs.", "etl"),
                 ("Keep the CRM up to date.", "crm"), ("Cover electrophysiology accounts and log calls in the CRM.", "crm"),
                 ("Track pacemaker accounts in Salesforce CRM.", "crm"), ("Maintain CRM documentation for arrhythmia programs.", "crm"), ("Experience with AI and LLM tools and JD Edwards.", "gen-ai"),
                 ("Manual QA testing of web releases.", "qa"), ("Quality assurance processes and audits.", "qa"), ("Experience in QA is required.", "qa")):
    assert id in found(said), (id, said)
# the title alone can show the field
for said, title in (("The CRM Product Support Specialist provides engineering support.", "Clinical Specialist II, Cardiac Rhythm Management"),
                    ("Answer questions from field staff regarding CRM products.", "Sales Representative, Cardiac Rhythm Management")):
    assert "crm" not in found(said, title), (title, said)
assert "php" in found("Maintain our sites.", "PHP Developer") and "qa" in found("Write test plans.", "QA Analyst")

# Applying through a tool, the hours of a day, a customer list and a student's standing are not the skill.
for said in ("Please submit your application in Workday.", "Complete your Professional Profile in Workday.", "Length of Workday: 8 hours.",
             "There is only one upload box in Workday to submit all documents."):
    assert "workday" not in found(said), said
assert "workday" in found("Three years of experience with Workday HCM.")
assert "salesforce" not in found("Trusted by Cursor, ElevenLabs, Salesforce, and Zoom.")
assert "salesforce" in found("Own our Salesforce instance.")
for said in ("Position reference XPG (SAP #50002500).", "Students must keep satisfactory academic (SAP) standing."):
    assert "sap" not in found(said), said
assert "sap" in found("Hands-on SAP implementation experience.")

print("ok")
