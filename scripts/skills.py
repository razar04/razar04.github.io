"""Which skills an ad asks for, read from its title and text. Only the skills listed here are ever tagged, and only
when the ad's own words show them. Built to miss rather than guess: a word that also means something else in
ordinary English or in another trade ("excel", "go", "R", "SAP", "GCP", "spark") counts only where the words
around it show which is meant.

Each skill is (id, name, group, rules). A rule is (trigger, pattern): the pattern is tried only when the trigger,
one lower-case word, is in the ad, which keeps half a million ads quick to read. No pattern means the word is
enough. Patterns are case-sensitive unless they start with (?i)."""
import re

WORD = re.compile(r"(?:a/b)|[a-z0-9+#]+(?:&[a-z0-9]+)*")
REACH = 90          # characters each side of a word that a pattern may look at

# names listed beside a programming language, a database or an analytics tool show that a short word is one too
LANG = r"(?:Python|SQL|SAS|Stata|MATLAB|Java|JavaScript|TypeScript|Scala|Julia|Rust|Ruby|Kotlin|C\+\+|C#|Node(?:\.js)?|SPSS|Tableau)"
SEP = r"\s*(?:,\s*(?:and\s+|or\s+)?|/|\s(?:and|or|&)\s)\s*"


def listed(word):
    """`word` next to a language in a list: "Python, R", "R/SQL", "Java or Go"."""
    return rf"{LANG}{SEP}{word}(?![\w&'+#-]|\.[A-Za-z])|(?<![\w&.+#-]){word}{SEP}{LANG}(?!\w)"


def plain(*words):
    return [(word, None) for word in words]


def phrase(trigger, pattern):
    return (trigger, f"(?i){pattern}")


S = []


def skill(group, id, name, rules):
    S.append((id, name, group, rules))


DATA, ENG, PRODUCT, FINANCE, OPS, MARKETING, SALES, PEOPLE, OFFICE = (
    "Data & analytics", "Engineering & cloud", "Product & design", "Finance & accounting", "Operations & supply chain",
    "Marketing", "Sales & customer", "HR & people", "Office & collaboration")

skill(DATA, "sql", "SQL", plain("sql", "mysql", "postgresql", "postgres", "tsql"))
skill(DATA, "python", "Python", plain("python", "pyspark"))
skill(DATA, "r", "R", [("rstudio", None), ("r", listed("R")), ("r", r"\bR (?:programming|language|Shiny|packages)\b|\b(?:in|using) R(?=[,.;)](?:\s|$))")])
skill(DATA, "sas", "SAS", [("sas", r"\bSAS\b(?![- ]?(?:No\.?\s*)?\d)")])
# "excel" is a verb far more often than a program
skill(DATA, "excel", "Excel", [("excel", r"\b(?:Microsoft|MS)[- ]?Excel\b"),
    ("excel", r"(?<!\w)Excel(?=\s*(?:[,;/)(]|and (?:PowerPoint|Word|Google|SQL|Access|Tableau|Power BI)\b|(?:skills?|models?|model(?:l)?ing|spreadsheets?|pivot|PivotTables?|VBA|formulas?|macros|functions|proficiency|experience)\b))"),
    ("excel", r"(?:[,;/(]\s*|\b(?:[Aa]dvanced|[Ii]ntermediate|[Pp]roficient (?:in|with)|[Pp]roficiency (?:in|with)|[Ee]xperience (?:in|with)|[Ss]kills? (?:in|with)|[Kk]nowledge of|[Ee]xpert(?:ise)? (?:in|with)) )Excel\b(?!\s+(?:in|at|as|within|through|by|when)\b)"),
    ("excel", r"\b(?:PowerPoint|Word|Outlook),? (?:and |& )?Excel\b"), ("vlookup", None), ("xlookup", None)])
skill(DATA, "tableau", "Tableau", plain("tableau"))
skill(DATA, "power-bi", "Power BI", [("powerbi", None), ("bi", r"(?i)\bpower[- ]?bi\b")])
skill(DATA, "looker", "Looker", [("looker", r"\bLooker\b"), ("lookml", None)])
skill(DATA, "qlik", "Qlik", plain("qlik", "qlikview", "qliksense"))
skill(DATA, "business-intelligence", "Business intelligence", [phrase("intelligence", r"(?<!collect )(?<!gather )(?<!collecting )(?<!gathering )(?<!leverage )(?<!leveraging )(?<!utilize )(?<!utilizing )(?<!communicate )(?<!data-driven )\bbusiness intelligence\b"),
    ("bi", r"(?<![\w-])BI(?=[ -](?:tools?|dashboards?|platforms?|developers?|reporting|analytics|solutions?|software)\b)")])
skill(DATA, "data-visualization", "Data visualization", [phrase("visualization", r"\bdata visuali[sz]ation"), phrase("visualisation", r"\bdata visuali[sz]ation"),
    phrase("visualizations", r"\bdata visuali[sz]ations"), phrase("dashboards", r"\b(?:build|building|create|creating|design|designing|develop|developing) (?:\w+ )?dashboards\b")])
skill(DATA, "dbt", "dbt", [("dbt", r"(?<![\w.])(?:dbt|DBT)(?![\w-])(?!\s*(?:therapy|skills|program|group|informed|certification))"), ])
skill(DATA, "snowflake", "Snowflake", [("snowflake", r"\bSnowflake\b")])
skill(DATA, "databricks", "Databricks", plain("databricks"))
skill(DATA, "bigquery", "BigQuery", plain("bigquery"))
skill(DATA, "redshift", "Redshift", [("redshift", r"\bRedshift\b")])
skill(DATA, "spark", "Spark", [("pyspark", None), ("spark", r"(?i)\bapache spark\b"),
    ("spark", rf"\bSpark(?=\s*(?:/|,\s*(?:Hadoop|Kafka|Flink|Hive|Databricks|Airflow|Python|Scala)|SQL\b|Streaming\b))|(?:Hadoop|Kafka|Databricks|Scala|Python|Hive|Flink){SEP}Spark\b")])
skill(DATA, "airflow", "Airflow", [("airflow", r"(?i)\bapache airflow\b"), ("airflow", r"\bAirflow\b(?=[^.]{0,60}\b(?:dbt|Python|Spark|Kafka|DAG|Snowflake|ETL|Dagster)\b)|\b(?:dbt|Python|Spark|Kafka|DAGs?|Snowflake|ETL|Dagster)\b[^.]{0,60}\bAirflow\b")])
skill(DATA, "kafka", "Kafka", plain("kafka"))
skill(DATA, "hadoop", "Hadoop", plain("hadoop"))
skill(DATA, "etl", "ETL & data pipelines", [("etl", r"\b(?:ETL|ELT)\b"), ("elt", r"\bELT\b(?=[^.]{0,40}\b(?:pipelines?|data|ETL)\b)"), phrase("pipelines", r"\bdata pipelines?\b"), phrase("pipeline", r"\bdata pipelines?\b")])
skill(DATA, "data-modeling", "Data modeling", [phrase("data", r"\bdata model(?:s|ing|ling)?\b|\bdimensional model(?:s|ing|ling)?\b")])
skill(DATA, "data-warehousing", "Data warehousing", [phrase("warehouse", r"\bdata warehous"), phrase("warehouses", r"\bdata warehous"), phrase("warehousing", r"\bdata warehous")])
skill(DATA, "statistics", "Statistics", [phrase("statistical", r"\bstatistical (?:analysis|analyses|model|models|modeling|modelling|methods?|techniques)\b"), phrase("statistics", r"\b(?:applied statistics|knowledge of statistics|statistics and probability|probability and statistics)\b")])
skill(DATA, "machine-learning", "Machine learning", [phrase("machine", r"\bmachine[- ]learning\b")])
skill(DATA, "gen-ai", "Generative AI & LLMs", [phrase("generative", r"\bgenerative ai\b"), ("genai", None), phrase("gen", r"\bgen[- ]ai\b"), ("llm", r"\bLLM(?=s\b|[- ](?:powered|based|applications?|agents?|models?|apps?|systems?|integration|evaluation|fine)\b)|\b(?:with|of|using|building|on|and) LLMs?\b(?!\s*(?:degree|in law))"),
    ("llms", r"\bLLMs\b"), phrase("language", r"\blarge language models?\b"), phrase("prompt", r"\bprompt engineering\b")])
skill(DATA, "ab-testing", "A/B testing", [phrase("a/b", r"\ba/b[- ]?(?:test|experiment)"), phrase("split", r"\bsplit[- ]testing\b")])
skill(DATA, "forecasting", "Forecasting", plain("forecasting"))
skill(DATA, "google-analytics", "Google Analytics", [phrase("google", r"\bgoogle analytics\b"), ("ga4", None)])
skill(DATA, "amplitude", "Amplitude", [("amplitude", r"(?:Mixpanel|Google Analytics|Heap|Looker|Tableau|Segment|FullStory|Pendo)[^.]{0,30}\bAmplitude\b|\bAmplitude\b[^.]{0,30}(?:Mixpanel|Google Analytics|Heap|Looker|Tableau|Segment|FullStory|Pendo)|(?i:product analytics)[^.]{0,30}\bAmplitude\b")])
skill(DATA, "mixpanel", "Mixpanel", plain("mixpanel"))
skill(DATA, "alteryx", "Alteryx", plain("alteryx"))
skill(DATA, "matlab", "MATLAB", plain("matlab"))
skill(DATA, "stata", "Stata", [("stata", r"\b(?:Stata|STATA)\b")])
skill(DATA, "spss", "SPSS", plain("spss"))
skill(DATA, "vba", "VBA", plain("vba"))

skill(ENG, "java", "Java", [("java", r"\bJava\b(?![- ]?(?:Script|script))|\bJAVA\b")])
skill(ENG, "javascript", "JavaScript", plain("javascript"))
skill(ENG, "typescript", "TypeScript", plain("typescript"))
skill(ENG, "cpp", "C++", [("c++", None)])
skill(ENG, "csharp", "C#", [("c#", None)])
skill(ENG, "go", "Go", [("golang", None), ("go", listed("Go")), ("go", r"\bGo (?:programming|language)\b|\b(?:written|services|backend) in Go\b")])
skill(ENG, "rust", "Rust", [("rust", listed("Rust")), ("rust", r"\bRust (?:programming|language|developer|engineer)\b|\b(?:written|services) in Rust\b")])
skill(ENG, "ruby", "Ruby", [("ruby", r"\bRuby on Rails\b"), ("ruby", listed("Ruby"))])
skill(ENG, "php", "PHP", [("php", r"(?i)(?<![\w.])php(?![\w]|\.\w)")])
skill(ENG, "scala", "Scala", [("scala", r"\bScala\b")])
skill(ENG, "kotlin", "Kotlin", plain("kotlin"))
skill(ENG, "swift", "Swift", [("swiftui", None), ("swift", r"\bSwift(?=\s*(?:/|,|and)\s*(?:Objective-?C|Kotlin|SwiftUI))|(?:Objective-?C|Kotlin)\s*(?:/|,|and|or)\s*Swift\b")])
skill(ENG, "react", "React", [("reactjs", None), ("react", r"\bReact(?:\.js| Native|JS)\b"), ("react", r"(?:JavaScript|TypeScript|Angular|Vue|HTML|CSS|Node(?:\.js)?|Redux|Next\.js)[^.]{0,30}\bReact\b|\bReact\b[^.]{0,30}(?:JavaScript|TypeScript|Angular|Vue|HTML|CSS|Node(?:\.js)?|Redux|Next\.js)")])
skill(ENG, "angular", "Angular", [("angular", r"\bAngular(?:JS)?\b(?![- ](?:momentum|velocity|position|resolution|rate|contact))")])
skill(ENG, "vue", "Vue", [("vuejs", None), ("vue", r"\bVue\.js\b|(?:React|Angular)\s*(?:/|,|and|or)\s*Vue\b|\bVue\s*(?:/|,|and|or)\s*(?:React|Angular)")])
skill(ENG, "nodejs", "Node.js", [("nodejs", None), ("node", r"\bNode\.?[Jj][Ss]\b|\bNode JS\b")])
skill(ENG, "dotnet", ".NET", [("net", r"(?<![A-Za-z0-9])\.NET\b|\bASP\.NET\b|\bdot[- ]?net\b"), ("dotnet", None)])
skill(ENG, "spring", "Spring Boot", [("spring", r"\bSpring ?Boot\b|\bSpring (?:Framework|MVC|Cloud)\b"), ("springboot", None)])
skill(ENG, "rest-apis", "REST APIs", [("rest", r"\bREST(?:ful)?\s+(?:APIs?|services|web services)\b|\bRESTful\b"), ("restful", None)])
skill(ENG, "graphql", "GraphQL", plain("graphql"))
skill(ENG, "microservices", "Microservices", plain("microservices", "microservice"))
skill(ENG, "aws", "AWS", [("aws", r"\bAWS\b"), phrase("amazon", r"\bamazon web services\b")])
skill(ENG, "azure", "Azure", [("azure", r"\bAzure\b")])
skill(ENG, "gcp", "Google Cloud (GCP)", [phrase("google", r"\bgoogle cloud\b"),
    ("gcp", r"(?:AWS|Azure|Kubernetes|BigQuery|Terraform|[Cc]loud)[^.]{0,50}\bGCP\b|\bGCP\b[^.]{0,50}(?:AWS|Azure|Kubernetes|BigQuery|Terraform|[Cc]loud)")])
skill(ENG, "kubernetes", "Kubernetes", plain("kubernetes", "k8s"))
skill(ENG, "docker", "Docker", plain("docker"))
skill(ENG, "terraform", "Terraform", plain("terraform"))
skill(ENG, "ansible", "Ansible", plain("ansible"))
skill(ENG, "cicd", "CI/CD", [("ci", r"\bCI\s*/\s*CD\b|\bCI\s*&\s*CD\b"), ("cicd", None), phrase("continuous", r"\bcontinuous (?:integration|delivery|deployment)\b")])
skill(ENG, "jenkins", "Jenkins", [("jenkins", r"(?:CI|CD|pipelines?|Git(?:Hub|Lab)?|Docker|Ansible|Terraform)[^.]{0,50}\bJenkins\b|\bJenkins\b[^.]{0,50}(?:CI\b|CD\b|pipelines?|Git|Docker|Ansible|Terraform)")])
skill(ENG, "git", "Git", [("github", r"\bGitHub(?! Copilot)\b"), ("gitlab", None), ("git", r"\bGit\b")])
skill(ENG, "linux", "Linux", plain("linux"))
skill(ENG, "shell", "PowerShell & shell scripting", [("powershell", None), phrase("shell", r"\bshell script"), phrase("bash", r"\bbash (?:script|shell)|(?:python|powershell|linux)[^.]{0,20}\bbash\b")])
skill(ENG, "splunk", "Splunk", plain("splunk"))
skill(ENG, "datadog", "Datadog", plain("datadog"))
skill(ENG, "servicenow", "ServiceNow", plain("servicenow"))
skill(ENG, "test-automation", "Test automation", [phrase("automation", r"\b(?:test|qa) automation\b"), phrase("automated", r"\bautomated test(?:ing|s)?\b"), ("selenium", r"\bSelenium\b")])
skill(ENG, "siem", "SIEM & incident response", [("siem", r"\bSIEM\b"), phrase("incident", r"\b(?:security incident response|incident response (?:plan|team|process)[^.]{0,40}security|cyber(?:security)? incident)")])
skill(ENG, "iam", "Identity & access management", [phrase("identity", r"\bidentity (?:and|&) access management\b"), ("okta", None)])
skill(ENG, "autocad", "AutoCAD", plain("autocad"))
skill(ENG, "solidworks", "SolidWorks", plain("solidworks"))

skill(PRODUCT, "jira", "Jira", plain("jira"))
skill(PRODUCT, "confluence", "Confluence", [("confluence", r"\bConfluence\b(?! of\b)")])
skill(PRODUCT, "asana", "Asana", [("asana", r"\bAsana\b")])
skill(PRODUCT, "figma", "Figma", plain("figma"))
skill(PRODUCT, "adobe", "Adobe Creative Suite", [phrase("adobe", r"\badobe (?:creative (?:suite|cloud)|photoshop|illustrator|indesign|xd)\b"), ("photoshop", None), ("indesign", None)])
skill(PRODUCT, "agile", "Agile & Scrum", [("scrum", None), ("kanban", None), ("safe", r"\bSAFe\b"),
    phrase("agile", r"\bagile (?:methodolog|development|environment|project|framework|practices|ceremon|delivery|principles|software)|\bagile ?/ ?(?:scrum|waterfall)")])
skill(PRODUCT, "roadmapping", "Product roadmaps", [phrase("roadmap", r"\bproduct road[- ]?maps?\b"), phrase("roadmaps", r"\bproduct road[- ]?maps\b")])
skill(PRODUCT, "user-research", "User research", [phrase("user", r"\buser research\b|\buser interviews\b"), phrase("usability", r"\busability (?:testing|studies|research)\b")])
skill(PRODUCT, "wireframing", "Wireframing & prototyping", [phrase("wireframes", r"\bwireframes\b"), phrase("wireframing", r"\bwireframing\b"), phrase("prototyping", r"\b(?:rapid|interactive|ui|ux|design) prototyping\b|\bwireframing and prototyping\b")])

skill(FINANCE, "gaap", "GAAP", plain("gaap"))
skill(FINANCE, "fpa", "FP&A", [("fp&a", None), phrase("financial", r"\bfinancial planning (?:and|&) analysis\b")])
skill(FINANCE, "financial-modeling", "Financial modeling", [phrase("financial", r"\bfinancial model(?:s|ing|ling)\b")])
skill(FINANCE, "budgeting", "Budgeting", plain("budgeting"))
skill(FINANCE, "month-end-close", "Month-end close", [phrase("month", r"\bmonth[- ]end (?:and year[- ]end )?clos"), phrase("close", r"\b(?:monthly|financial|accounting) close (?:process|cycle)\b")])
skill(FINANCE, "accounts-payable", "Accounts payable", [phrase("payable", r"\baccounts payable\b")])
skill(FINANCE, "accounts-receivable", "Accounts receivable", [phrase("receivable", r"\baccounts receivable\b"), phrase("receivables", r"\baccounts receivables\b")])
skill(FINANCE, "revenue-recognition", "Revenue recognition", [phrase("recognition", r"\brevenue recognition\b"), ("606", r"\bASC ?606\b"), ("asc606", None)])
skill(FINANCE, "sox", "SOX compliance", [("sox", r"\bSOX\b"), ("sarbanes", None)])
skill(FINANCE, "audit", "Auditing", [phrase("audit", r"\b(?:internal|external|financial) audits?\b|\baudit (?:experience|procedures|engagements)\b"), phrase("auditing", r"\b(?:experience|background|knowledge) (?:in|of|with) (?:\w+ )?auditing\b|\bauditing (?:standards|procedures|experience|principles)\b|\baccounting (?:and|&) auditing\b|\bauditing (?:and|&) accounting\b")])
skill(FINANCE, "tax", "Tax", [phrase("tax", r"\btax (?:returns?|preparation|compliance|accounting|provision|planning|filings?|research)\b")])
skill(FINANCE, "cpa", "CPA", [phrase("certified", r"\bcertified public accountant\b"),
    ("cpa", r"(?:[Ll]icensed|[Aa]ctive) CPA\b|\bCPA (?:license|licensure|certification|required|preferred|designation|is\b|a plus)|\bCPA\b(?=[^.]{0,40}\b(?:preferred|required|licens|certif|a plus)\b)(?![^.]{0,60}\b(?:CPM|CPC|CTR|ROAS)\b)")])
skill(FINANCE, "netsuite", "NetSuite", plain("netsuite"))
skill(FINANCE, "quickbooks", "QuickBooks", plain("quickbooks"))
skill(FINANCE, "sap", "SAP", [("sap", r"(?<![\w/&])SAP(?![\w&]|\s*/\s*GAAP)"), ("s4hana", None), ("4hana", None), ("hana", r"\bS/4 ?HANA\b|\bSAP\b")])
skill(FINANCE, "oracle", "Oracle ERP & database", [("oracle", r"\bOracle (?:ERP|EBS|E-Business|Cloud|Fusion|Financials|HCM|[Dd]atabases?|DB|PL/SQL|SQL)\b|\b(?:SAP|SQL Server|PostgreSQL|MySQL)\s*(?:,|/|or|and)\s*Oracle\b"), ("pl", r"\bPL/SQL\b")])
skill(FINANCE, "hyperion", "Hyperion", plain("hyperion"))
skill(FINANCE, "anaplan", "Anaplan", plain("anaplan"))
skill(FINANCE, "adaptive", "Adaptive Planning", [phrase("adaptive", r"\badaptive (?:planning|insights)\b")])
skill(FINANCE, "bloomberg", "Bloomberg terminal", [phrase("bloomberg", r"\bbloomberg terminal\b|\b(?:capiq|factset)\b[^.]{0,30}\bbloomberg\b|\bbloomberg\b[^.]{0,30}\b(?:capiq|factset)\b")])
skill(FINANCE, "coupa", "Coupa", [("coupa", r"\bCoupa\b")])

skill(OPS, "supply-chain", "Supply chain", [phrase("supply", r"\bsupply[- ]chain (?:management|planning|experience|operations|analytics|strategy|optimization|analysis|processes)\b|\b(?:experience|degree|background) in supply[- ]chain\b")])
skill(OPS, "procurement", "Procurement", [phrase("procurement", r"\bprocurement (?:experience|process|processes|management|strategy|operations|activities|policies)\b|\b(?:experience|background) in procurement\b|\bstrategic sourcing\b"), phrase("sourcing", r"\bstrategic sourcing\b")])
skill(OPS, "inventory", "Inventory management", [phrase("inventory", r"\binventory (?:management|control|planning|optimization)\b")])
skill(OPS, "logistics", "Logistics", [phrase("logistics", r"\blogistics (?:management|planning|operations|coordination|experience)\b|\b(?:experience|background|degree) in logistics\b")])
skill(OPS, "demand-planning", "Demand planning", [phrase("demand", r"\bdemand (?:planning|forecasting)\b")])
skill(OPS, "lean", "Lean", [phrase("lean", r"\blean (?:six[- ]sigma|manufacturing|methodolog|principles|practices|tools|certification)\b|\b(?:six[- ]sigma|kaizen)\b[^.]{0,20}\blean\b"), ("kaizen", None)])
skill(OPS, "six-sigma", "Six Sigma", [phrase("sigma", r"\bsix[- ]sigma\b")])
skill(OPS, "erp", "ERP systems", [("erp", r"\bERP\b"), phrase("enterprise", r"\benterprise resource planning\b")])
skill(OPS, "process-improvement", "Process improvement", [phrase("process", r"\bprocess improvements?\b"), phrase("improvement", r"\bprocess improvement\b")])
skill(OPS, "vendor-management", "Vendor management", [phrase("vendor", r"\bvendor management\b")])
skill(OPS, "contract-management", "Contract management", [phrase("contract", r"\bcontract (?:management|negotiation|administration)\b"), phrase("contracts", r"\b(?:negotiate|negotiating|managing) contracts\b")])
skill(OPS, "qa", "Quality assurance (QA)", [
    ("qa", r"\bQA(?=\s*(?:/\s*QC\b|[- ](?i:testing|tester|test|analyst|engineer|lead|manager|automation|process(?:es)?|procedures|program|standards|methodolog|practices|experience|specialist|activities)))|(?i:experience|background|knowledge) (?:in|of|with) QA\b"),
    phrase("assurance", r"\bquality assurance (?:testing|analyst|engineer|lead|manager|specialist|process(?:es)?|procedures|program|methodolog|principles|practices|experience)|\b(?:experience|background|knowledge) (?:in|of|with) quality assurance\b|\bquality assurance\s*/\s*quality control\b")])
skill(OPS, "change-management", "Change management", [phrase("change", r"\bchange management\b")])
skill(OPS, "project-management", "Project management", [phrase("project", r"\bproject management\b")])
skill(OPS, "pmp", "PMP", [("pmp", r"\bPMP\b")])

skill(MARKETING, "hubspot", "HubSpot", plain("hubspot"))
skill(MARKETING, "marketo", "Marketo", plain("marketo"))
skill(MARKETING, "braze", "Braze", [("braze", r"\bBraze\b(?=[^.]{0,60}\b(?:Iterable|Marketo|Klaviyo|lifecycle|email|CRM|push|campaign))|\b(?:Iterable|Marketo|Klaviyo|lifecycle|email|CRM|campaign)[^.]{0,60}\bBraze\b")])
skill(MARKETING, "klaviyo", "Klaviyo", plain("klaviyo"))
skill(MARKETING, "seo", "SEO", [("seo", r"\bSEO\b")])
skill(MARKETING, "paid-search", "Paid search (SEM/PPC)", [phrase("search", r"\bpaid search\b"), ("ppc", r"\bPPC\b(?=[^.]{0,40}\b(?:campaigns?|ads|advertising|search|SEO|SEM)\b)|\b(?:SEO|SEM|paid)\b[^.]{0,30}\bPPC\b"), phrase("google", r"\bgoogle ads\b"), ("sem", r"\bSEO\s*(?:/|and|&)\s*SEM\b|\bSEM (?:campaigns?|strategy|platforms?)\b")])
skill(MARKETING, "paid-social", "Paid social", [phrase("social", r"\bpaid social\b"), phrase("ads", r"\b(?:meta|facebook|linkedin|tiktok) ads\b")])
skill(MARKETING, "email-marketing", "Email marketing", [phrase("email", r"\be-?mail marketing\b")])
skill(MARKETING, "content-marketing", "Content marketing", [phrase("content", r"\bcontent (?:marketing|strategy)\b")])
skill(MARKETING, "social-media", "Social media marketing", [phrase("social", r"\bsocial media (?:marketing|management|strategy|campaigns|content)\b")])
skill(MARKETING, "copywriting", "Copywriting", plain("copywriting"))
skill(MARKETING, "canva", "Canva", [("canva", r"\bCanva\b")])

skill(SALES, "salesforce", "Salesforce", [("salesforce", r"\bSalesforce\b|\bSalesForce\b"), ("sfdc", None)])
skill(SALES, "crm", "CRM", [("crm", r"\bCRM\b"), phrase("customer", r"\bcustomer relationship management\b")])
skill(SALES, "zendesk", "Zendesk", plain("zendesk"))
skill(SALES, "gainsight", "Gainsight", plain("gainsight"))
skill(SALES, "meddic", "MEDDIC sales method", plain("meddic", "meddpicc"))
skill(SALES, "pipeline-management", "Sales pipeline management", [phrase("pipeline", r"\bsales pipeline\b|\bpipeline management\b")])

skill(PEOPLE, "workday", "Workday", [("workday", r"(?:\b(?:in|with|using|of|and|on)\s+|[,/(]\s*)Workday\b(?!\s*(?i:account|application|applicant|candidate|profile|careers?|site|portal|privacy|polic|login|system to apply))|\bWorkday(?=\s*(?:HCM|Financials|Recruiting|Payroll|Adaptive|Studio|/|,\s*(?:ADP|SAP|Oracle|UKG|SuccessFactors)|experience|reporting|implementation|integrations?|configuration|modules?))")])
skill(PEOPLE, "adp", "ADP", [("adp", r"\bADP\b")])
skill(PEOPLE, "ukg", "UKG", [("ukg", r"\bUKG\b"), ("ultipro", None)])
skill(PEOPLE, "hris", "HRIS", [("hris", r"\bHRIS\b")])
skill(PEOPLE, "payroll", "Payroll processing", [phrase("payroll", r"\bpayroll (?:processing|experience|system|systems|administration|software|tax|operations)\b|\bprocess(?:ing)? payroll\b")])
skill(PEOPLE, "benefits-admin", "Benefits administration", [phrase("benefits", r"\bbenefits administration\b"), phrase("enrollment", r"\bopen enrollment (?:process|administration|support)\b")])
skill(PEOPLE, "employee-relations", "Employee relations", [phrase("relations", r"\bemployee relations\b")])
skill(PEOPLE, "recruiting", "Full-cycle recruiting", [phrase("cycle", r"\bfull[- ]cycle (?:recruit|talent)"), phrase("sourcing", r"\b(?:candidate|talent) sourcing\b|\bsourcing (?:passive )?candidates\b"), phrase("boolean", r"\bboolean search")])
skill(PEOPLE, "employment-law", "Employment law", [phrase("employment", r"\b(?:knowledge of|experience (?:with|in)) [^.]{0,30}employment laws?\b")])

skill(OFFICE, "powerpoint", "PowerPoint", plain("powerpoint"))
skill(OFFICE, "sharepoint", "SharePoint", plain("sharepoint"))
skill(OFFICE, "power-automate", "Power Automate & Power Apps", [phrase("power", r"\bpower (?:automate|apps|platform)\b")])
skill(OFFICE, "google-workspace", "Google Workspace", [phrase("google", r"\bgoogle (?:workspace|sheets|suite)\b"), phrase("suite", r"\bg[- ]suite\b")])

IDS = [s[0] for s in S]
NUMBER = {id: n for n, id in enumerate(IDS)}

# what else people type for a skill, offered by the search box
ALIASES = {"power-bi": ["powerbi", "pbi"], "gcp": ["gcp", "google cloud"], "kubernetes": ["k8s"], "go": ["golang"], "machine-learning": ["ml"],
           "gen-ai": ["ai", "llm", "genai"], "salesforce": ["sfdc"], "fpa": ["fpa", "financial planning"], "ab-testing": ["ab testing", "experimentation"],
           "excel": ["microsoft excel", "ms excel", "spreadsheets"], "agile": ["scrum", "kanban"], "cicd": ["devops pipelines"], "dotnet": ["dotnet", "c sharp .net"],
           "csharp": ["c sharp"], "cpp": ["cpp"], "crm": ["customer relationship"], "erp": ["enterprise resource"], "etl": ["elt", "data pipelines"],
           "business-intelligence": ["bi"], "qa": ["qa", "quality assurance", "quality control"], "adobe": ["photoshop", "illustrator"], "paid-search": ["sem", "ppc", "google ads"], "aws": ["amazon web services"],
           "javascript": ["js"], "typescript": ["ts"], "nodejs": ["node", "node js"], "react": ["reactjs", "react js"], "vue": ["vuejs", "vue js"],
           "angular": ["angularjs"], "shell": ["powershell", "shell scripting", "bash"], "google-analytics": ["ga4"], "spring": ["spring"],
           "rest-apis": ["rest api"], "microservices": ["microservice"], "data-warehousing": ["data warehouse"], "powerpoint": ["ppt"],
           "google-workspace": ["google sheets", "google docs"], "benefits-admin": ["benefits"]}

COMPILED = [[(trigger, re.compile(pattern) if pattern else None) for trigger, pattern in rules] for *_, rules in S]

# Abbreviations another trade also uses. A mention counts only where the words around it do not show that meaning
# (UNLESS), and for two of them only where they do show this one (NEEDS).
UNLESS = {
    "php": r"(?i)partial hospitali|\bIOP\b|outpatient",                     # partial hospitalisation programme
    # how to apply ("submit your application in Workday") and hours ("Length of Workday") are not the skill
    "workday": r"(?i)\b(?:apply|applying|submit\w*)\b[^.]{0,100}\bworkday\b|\bworkday\b[^.]{0,40}\b(?:to apply|your application)\b"
               r"|\bworkday\b[^.]{0,40}\bto (?:submit|upload)\b[^.]{0,40}\b(?:documents?|materials|application|resume)"
               r"|professional profile|internal (?:career|application|job)|career(?:s)? (?:portal|site|opportunities)|length of workday|professional workday|\bworkday\s*:",
    "salesforce": r"(?i)\b(?:trusted by|customers? (?:include|like|such as)|clients? (?:include|like|such as)|backed by)\b[^.]{0,120}\bsalesforce\b",   # a customer list
    "sas": r"\bSATA\b|\bSCSI\b|NVMe|\bSSDs?\b|\bSAS FAB\b|(?i:substance (?:abuse|use))",    # disks; substance abuse specialist
    "dbt": r"(?i)\bCBT\b|dialectic|therap(?:y|ies|ist)|behaviou?ral (?:health|therap)|\bEMDR\b|\bOCD\b|motivational interview|clinician",
    "erp": r"(?i)\bOCD\b|\bCBT\b|response prevention|exposure (?:and|&) response|\btherap(?:y|ies|ist)\b|emergency (?:response|action) (?:plan|procedure)",
    "etl": r"(?:\b(?:UL|CSA|NSF|CE|TUV|FCC)\b\s*(?:,|/|or|and|&)\s*)ETL\b|\bETL\s*(?:,|/|or|and|&)\s*(?:UL|CSA|NSF)\b"    # a safety mark
           r"|\bETL[- ](?:[Ll]ist|[Cc]ertif|[Mm]ark|[Aa]pprov|[Ll]abel)|Intertek",
    "crm": r"(?i)certified records|records (?:manager|analyst)|\bICRM\b|crew resource|\bEP (?:or|and|/) ?CRM\b",
    "gcp": r"(?i)clinical practice|\bICH\b|\bGLP\b|\bGMP\b|\bGCLP\b",
    "gen-ai": r"\bJ\.?D\.?\s*(?:/|,|and|or|&)\s*LL\.?M\b|\bLLM\s*(?:/|,|and|or|&)\s*J\.?D\b|\bLLM (?:in (?:Tax|Law)|degree|opportunit|student|candidate)",
}
NEEDS = {
    "php": r"(?i)\b(?:laravel|symfony|wordpress|drupal|magento|mysql|sql|javascript|typescript|html|css|python|java|ruby|perl|node|react|vue|angular|linux|apache|lamp|backend|back[- ]end|full[- ]stack|web|developers?|programming|coding)\b|c\+\+|c#|\.net\b",
    "dbt": r"(?i)\b(?:sql|snowflake|bigquery|redshift|databricks|airflow|looker|tableau|data|analytics|elt|etl|pipelines?|warehouse|python|fivetran|dagster|model(?:s|ing)?)\b",
}
UNLESS = {IDS.index(id): re.compile(pattern) for id, pattern in UNLESS.items()}
NEEDS = {IDS.index(id): re.compile(pattern) for id, pattern in NEEDS.items()}
# AWS is also the American Welding Society: an ad about welding needs a cloud word beside the letters
# CRM is also cardiac rhythm management: in an ad from that field the letters count only where the ad shows the software too
CARDIAC = re.compile(r"(?i)cardiac rhythm|rhythm (?:management|tech)|electrophysiolog|\barrhythmi|pacemaker|defibrillat")
CRM_SOFTWARE = re.compile(
    r"(?i)\bCRM[ -](?:system|software|tool|platform|database|documentation|records|data)s?\b|customer relationship management"
    r"|\b(?:salesforce|veeva|hubspot|microsoft dynamics|dynamics 365)\b[^.]{0,40}\bCRM\b|\bCRM\b[^.]{0,40}\b(?:salesforce|veeva|hubspot)\b"
    r"|\b(?:log(?:s|ged|ging)?|document(?:s|ing)?|enter(?:s|ing)?|updat(?:e|es|ing))\b[^.]{0,60}\b(?:in|into) (?:the |our )?CRM\b")
WELDING = re.compile(r"(?i)\bweld|brazing|\bCWI\b|\bAWS D\d")
CLOUDS = r"(?:\bcloud\b|\bEC2\b|\bS3\b|\blambda\b|azure|\bGCP\b|kubernetes|terraform|devops|docker)"
CLOUD_AWS = re.compile(rf"(?i)amazon web services|{CLOUDS}[^.]{{0,80}}\bAWS\b|\bAWS\b[^.]{{0,80}}{CLOUDS}")
TRIGGERS = {}
for number, rules in enumerate(COMPILED):
    for trigger, pattern in rules:
        TRIGGERS.setdefault(trigger, []).append((number, pattern))
# Employers whose name is a skill: their ads name their own product in every posting, asked for or not.
VENDORS = {"salesforce": ("salesforce",), "snowflake": ("snowflake",), "databricks": ("databricks",), "workday": ("workday",),
           "oracle": ("oracle",), "sap": ("sap",), "sas": ("sas",), "adobe": ("adobe",), "datadog": ("datadog",), "splunk": ("splunk",),
           "servicenow": ("servicenow",), "hubspot": ("hubspot",), "atlassian": ("jira", "confluence"), "figma": ("figma",),
           "asana": ("asana",), "github": ("git",), "gitlab": ("git",), "braze": ("braze",), "klaviyo": ("klaviyo",),
           "zendesk": ("zendesk",), "gainsight": ("gainsight",), "ukg": ("ukg",), "adp": ("adp",), "coupa": ("coupa",),
           "bloomberg": ("bloomberg",), "canva": ("canva",), "docker": ("docker",), "okta": ("iam",), "tableau": ("tableau",),
           "alteryx": ("alteryx",), "anaplan": ("anaplan",), "amplitude": ("amplitude",), "mixpanel": ("mixpanel",),
           "amazon": ("aws",), "google": ("gcp", "google-analytics", "google-workspace")}
# in defence and intelligence ads "SAP" is a Special Access Program
CLEARANCE = re.compile(r"(?i:special access|special program access)|\bJSIG\b|(?i:clearance)[^.\n]{0,20}\bSAP\b|\b(?:obtain|maintain) SAP\b|\bSAPF\b|\bSAP(?:/SAR| [Cc]learance| [Aa]ccess| [Ee]ligib| [Ll]evel| [Ff]acilit| [Ee]nvironment)"
                       r"|\b(?:SCI|[Cc]ollateral)\s*(?:,|/|and|&|or)\s*SAP\b|\bSAP\s*(?:,|/|and|&|or)\s*SCI\b")
SAP_MODULE = re.compile(r"\bSAP (?:S/4|ECC|ERP|HANA|BW|BusinessObjects|SuccessFactors|Ariba|Concur|FICO|FI\b|MM\b|SD\b)|\bS/?4 ?HANA\b")
# other wording that means "SAP" is not the software
NOT_SOFTWARE_SAP = re.compile(r"(?i)statutory accounting principles|satisfactory academic progress|substance abuse professional|GAAP\s*(?:/|and|&)\s*SAP\b|\bSAP\s*(?:/|and|&)\s*GAAP"
                              r"|\bSAP\s*#\s*\d|academic\s*\(SAP\)|\(SAP\)\s*standing|\bSAP standing\b")          # a position number; academic standing
SAP_SOFTWARE = re.compile(r"\bSAP (?:S/4|ECC|ERP|HANA|BW|BusinessObjects|SuccessFactors|Ariba|Concur|FI\b|FICO|MM\b|SD\b|system|modules?|implementation|experience)")
# a short word that a list of languages would make one too, where it plainly is something else
NOT_A_LANGUAGE = re.compile(r"(?i)\bR&D\b|\bgo[- ](?:to|live)\b")


PLACE = {}


def around(said, low, word, most=60):
    """The stretches of the ad on either side of each place the word stands. A pattern is only tried there, so that
    half a million long ads are read in minutes and not hours."""
    if word not in PLACE:
        # the word comes first, so the search can jump from one place it stands to the next
        PLACE[word] = re.compile(rf"{re.escape(word)}(?<![a-z0-9+#]{re.escape(word)})(?![a-z0-9+#])")
    start = end = None
    for found in PLACE[word].finditer(low):
        a, b = max(0, found.start() - REACH), found.end() + REACH
        if start is None:
            start, end = a, b
        elif a <= end:              # places close together share one stretch
            end = b
        else:
            yield said[start:end]
            start, end, most = a, b, most - 1
            if not most:
                return
    if start is not None:
        yield said[start:end]


URL = re.compile(r"(?:https?://|www\.)[^\s)\]>\"']*")


def read(title, text, company=""):
    """The numbers of the skills the ad shows, lowest first. text: the ad's description with its markup removed."""
    said = f"{title}. {text}" if text else title
    if "http" in said or "www." in said:        # a web address names no skill: "web.php" is not PHP
        said = URL.sub(" ", said)
    low = said.lower()
    if len(low) != len(said):       # a rare letter grows when lowered, which would shift every place
        said = low = said.replace("\u0130", "I").lower() if "\u0130" in said else low
    found = set()
    for trigger in TRIGGERS.keys() & set(WORD.findall(low)):
        near = None
        for number, pattern in TRIGGERS[trigger]:
            if number in found:
                continue
            if pattern is None:
                found.add(number)
                continue
            if near is None:
                near = list(around(said, low, trigger))
            unless, needs = UNLESS.get(number), NEEDS.get(number)
            if any(pattern.search(stretch) and not (unless and unless.search(stretch)) and (not needs or needs.search(stretch))
                   for stretch in near):
                found.add(number)
    if NUMBER["aws"] in found and WELDING.search(said) and not CLOUD_AWS.search(said):
        found.discard(NUMBER["aws"])
    if NUMBER["crm"] in found and CARDIAC.search(said) and not CRM_SOFTWARE.search(said):
        found.discard(NUMBER["crm"])
    if NUMBER["sap"] in found:
        if CLEARANCE.search(said):
            if not SAP_MODULE.search(said):
                found.discard(NUMBER["sap"])
        elif NOT_SOFTWARE_SAP.search(said) and not SAP_SOFTWARE.search(said):
            found.discard(NUMBER["sap"])
    first = WORD.search(company.lower())
    own = {NUMBER[id] for id in VENDORS.get(first.group() if first else "", ())} & found
    if own:                         # kept only where the job title names it
        found -= own - set(read(title, ""))
    return sorted(found)


def listing(counts):
    """The vocabulary as the page reads it: [{id, name, group, also, n}] in the order skills are numbered."""
    return [{"id": id, "name": name, "group": group, "also": ALIASES.get(id, []), "n": counts.get(n, 0)} for n, (id, name, group, _) in enumerate(S)]
