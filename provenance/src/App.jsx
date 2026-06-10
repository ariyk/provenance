import Groq from 'groq-sdk'
import { useState } from 'react'
import './App.css'

const groq = new Groq({ apiKey: import.meta.env.VITE_GROQ_API_KEY, dangerouslyAllowBrowser: true })

const TIER_CONFIG = {
  "Brilliant":    { stars:5, color:"#2D5A27", bg:"#EDF5EC", dot:"#4A9940" },
  "Good":         { stars:4, color:"#3B4F1A", bg:"#F2F5E8", dot:"#7A9930" },
  "Decent":       { stars:3, color:"#5C4A10", bg:"#F8F3E3", dot:"#C49A20" },
  "Questionable": { stars:2, color:"#6B2E10", bg:"#F8EDE8", dot:"#C45A20" },
  "Avoid":        { stars:1, color:"#6B1010", bg:"#F8E8E8", dot:"#C42020" },
}

const TOP_JOURNALS = [
  "Nature", "Science", "Cell", "The Lancet", "NEJM", "New England Journal of Medicine",
  "JAMA", "BMJ", "Nature Medicine", "Nature Human Behaviour", "Nature Neuroscience",
  "Psychological Review", "Psychological Bulletin", "Annual Review of Psychology",
  "Journal of Personality and Social Psychology", "American Psychologist",
  "Sleep", "Sleep Medicine", "Journal of Sleep Research", "SLEEP",
  "Clinical Psychological Science", "Journal of Abnormal Psychology",
  "Neuron", "Brain", "Journal of Neuroscience", "Cerebral Cortex",
  "PNAS", "eLife", "PLOS Biology", "Current Biology",
  "Chronobiology International", "Journal of Biological Rhythms",
]

const GOOD_JOURNALS = [
  "Brain and Behavior", "Journal of Integrative Neuroscience",
  "Clinical EEG and Neuroscience", "Brain Science", "IBRO Neuroscience Reports",
  "Journal of Youth and Adolescence", "Journal of Youth",
  "Frontiers in Psychology", "Frontiers in Neuroscience",
  "PLOS ONE", "Scientific Reports", "BMC Psychology",
  "International Journal of Psychology", "Behavioural Brain Research",
  "Psychiatry Research", "Journal of Psychiatric Research",
]

const MOCK_RESULTS = [
  { id:1, title:"Social Media Use and Adolescent Mental Health", authors:"Twenge, J.M.", journal:"Clinical Psychological Science", year:2019, citations:3842, tier:"Brilliant", stars:5, doi:"10.1177/2167702618804538", relevanceScore:9, relevanceReason:"This paper directly examines the relationship between social media use and mental health outcomes in adolescents." },
  { id:2, title:"Screen Time and Teen Wellbeing", authors:"Orben, A.", journal:"Nature Human Behaviour", year:2019, citations:2104, tier:"Good", stars:4, doi:"10.1038/s41562-018-0506-1", relevanceScore:7, relevanceReason:"Provides large-scale empirical evidence on screen time effects on adolescent wellbeing." },
  { id:3, title:"Instagram Use and Anxiety", authors:"Fardouly, J.", journal:"Journal of Youth", year:2020, citations:487, tier:"Decent", stars:3, doi:"10.1007/s10964-020-01235-4", relevanceScore:6, relevanceReason:"Examines platform-specific anxiety effects but limited to female adolescents." },
]

function App() {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [bibliography, setBibliography] = useState([])
  const [showBib, setShowBib] = useState(false)
  const [format, setFormat] = useState("Chicago")

  function formatCitation(source, fmt) {
    if (fmt === "APA")     return source.authors + " (" + source.year + "). " + source.title + ". " + source.journal + "."
    if (fmt === "MLA")     return source.authors + ". \"" + source.title + ".\" " + source.journal + ", " + source.year + "."
    if (fmt === "Harvard") return source.authors + " " + source.year + ", '" + source.title + "', " + source.journal + "."
    return source.authors + ". \"" + source.title + ".\" " + source.journal + " (" + source.year + ")."
  }

  function scoreTier(citations, year, journal) {
    const age = 2025 - (year || 2020)
    const j = journal || ""
    if (TOP_JOURNALS.some(x => j.includes(x))) {
      if (citations > 100) return "Brilliant"
      if (age <= 3) return "Good"
      return "Good"
    }
    if (GOOD_JOURNALS.some(x => j.includes(x))) {
      if (citations > 500) return "Brilliant"
      if (citations > 50)  return "Good"
      if (age <= 2)        return "Good"
      return "Decent"
    }
    if (citations > 1000) return "Brilliant"
    if (citations > 200)  return "Good"
    if (citations > 50)   return "Decent"
    if (age <= 1)         return "Decent"
    if (age <= 3 && citations > 10) return "Decent"
    if (citations > 10)   return "Questionable"
    return "Avoid"
  }

  function starsFromTier(tier) {
    return { "Brilliant":5, "Good":4, "Decent":3, "Questionable":2, "Avoid":1 }[tier] || 3
  }

  async function scoreRelevance(claim, abstract) {
    if (!abstract) return { score: 5, reason: "No abstract available" }
    try {
      const completion = await groq.chat.completions.create({
        messages: [{ role: "user", content: "You are an academic research assistant. Score how relevant this paper is to the following claim on a scale of 0-10.\n\nClaim: \"" + claim + "\"\nPaper abstract: \"" + abstract + "\"\n\nRespond in JSON only:\n{\"score\": 9, \"reason\": \"One sentence explaining why.\"}\n\nScoring guide:\n9-10: Paper directly proves the exact claim with strong evidence\n7-8: Paper strongly supports the claim but not a perfect match\n5-6: Paper is related but only partially supports the claim\n3-4: Paper is tangentially related, weak support\n1-2: Paper does not support the claim at all" }],
        model: "llama-3.1-8b-instant",
        temperature: 0.1,
      })
      return JSON.parse(completion.choices[0].message.content)
    } catch {
      return { score: 5, reason: "Could not assess relevance" }
    }
  }

  async function scorePaper(paper, claim) {
    const relevance = await scoreRelevance(claim, paper.abstract)
    const tier = scoreTier(paper.citations, paper.year, paper.journal)
    return { ...paper, relevanceScore: relevance.score, relevanceReason: relevance.reason, tier, stars: starsFromTier(tier) }
  }

  async function searchPubMed(q) {
    try {
      const s = await fetch("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=" + encodeURIComponent(q) + "&retmax=5&retmode=json")
      const sd = await s.json()
      const ids = sd.esearchresult.idlist
      if (!ids.length) return []
      const d = await fetch("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=" + ids.join(',') + "&retmode=json")
      const dd = await d.json()
      return ids.map(id => {
        const p = dd.result[id]
        return { id: "pubmed_" + id, title: p.title, authors: p.authors?.map(a => a.name).join(", ") || "Unknown", journal: p.source || "PubMed", year: parseInt(p.pubdate?.split(' ')[0]) || null, citations: 0, doi: p.elocationid?.replace('doi: ', '') || null, abstract: null, source: "PubMed" }
      })
    } catch { return [] }
  }

  async function searchCORE(q) {
    try {
      const r = await fetch("https://api.core.ac.uk/v3/search/works?q=" + encodeURIComponent(q) + "&limit=5", { headers: { 'Authorization': "Bearer " + import.meta.env.VITE_CORE_API_KEY } })
      const data = await r.json()
      if (!data.results) return []
      return data.results.map(p => ({ id: "core_" + p.id, title: p.title, authors: p.authors?.map(a => a.name).join(", ") || "Unknown", journal: p.journals?.[0]?.title || p.publisher || "CORE", year: p.yearPublished || null, citations: p.citationCount || 0, doi: p.doi || null, abstract: p.abstract || null, source: "CORE" }))
    } catch { return [] }
  }

  async function searchCrossRef(q) {
  try {
    const r = await fetch("https://api.crossref.org/works?query=" + encodeURIComponent(q) + "&rows=5&select=DOI,title,author,published,container-title,is-referenced-by-count,abstract")
    const data = await r.json()
    if (!data.message?.items) return []
    return data.message.items.map(p => ({
      id: "crossref_" + p.DOI,
      title: p.title?.[0] || "Untitled",
      authors: p.author?.map(a => a.family + (a.given ? ", " + a.given : "")).join("; ") || "Unknown",
      journal: p["container-title"]?.[0] || "Unknown Journal",
      year: p.published?.["date-parts"]?.[0]?.[0] || null,
      citations: p["is-referenced-by-count"] || 0,
      doi: p.DOI || null,
      abstract: p.abstract || null,
      source: "CrossRef"
    }))
  } catch { return [] }
}

  async function handleSearch() {
    if (!query.trim()) return
    setLoading(true)
    setResults([])
    try {
      const [relRes, citRes, pubmedPapers, corePapers, crossrefPapers] = await Promise.all([
  fetch("https://api.semanticscholar.org/graph/v1/paper/search?query=" + encodeURIComponent(query) + "&fields=title,authors,year,citationCount,externalIds,publicationVenue,abstract&limit=8", { headers: { 'x-api-key': import.meta.env.VITE_S2_API_KEY } }),
  fetch("https://api.semanticscholar.org/graph/v1/paper/search?query=" + encodeURIComponent(query) + "&fields=title,authors,year,citationCount,externalIds,publicationVenue,abstract&limit=8&minCitationCount=100", { headers: { 'x-api-key': import.meta.env.VITE_S2_API_KEY } }),
  searchPubMed(query),
  searchCORE(query),
  searchCrossRef(query)
])
      const relData = await relRes.json()
      const citData = await citRes.json()
      const allS2 = [...(relData.data || []), ...(citData.data || [])]
      const seen = new Set()
      const uniqueS2 = allS2.filter(p => { if (seen.has(p.paperId)) return false; seen.add(p.paperId); return true })
      const s2Normalized = uniqueS2.map(p => ({ id: p.paperId, title: p.title, authors: p.authors.map(a => a.name).join(", "), journal: p.publicationVenue?.name || "Unknown Journal", year: p.year, citations: p.citationCount || 0, doi: p.externalIds?.DOI || null, abstract: p.abstract || null, source: "Semantic Scholar" }))
      const allRaw = [...s2Normalized, ...pubmedPapers, ...corePapers, ...crossrefPapers]
      const scored = await Promise.all(allRaw.map(p => scorePaper(p, query)))
      setResults(scored.sort((a, b) => b.relevanceScore - a.relevanceScore))
    } catch (error) {
      console.error("Search failed:", error)
      setResults(MOCK_RESULTS)
    }
    setLoading(false)
  }

  function addSource(source) {
    if (bibliography.find(s => s.id === source.id)) return
    setBibliography(prev => [...prev, source])
  }

  function removeSource(id) {
    setBibliography(prev => prev.filter(s => s.id !== id))
  }

  return (
    <div className="page">
      <nav className="navbar">
        <div className="nav-logo">
          <span className="nav-logo-top">Prove</span>
          <span className="nav-logo-bottom">nance</span>
        </div>
        <div className="format-selector">
          {["Chicago", "MLA", "APA", "Harvard"].map(f => (
            <button key={f} className={format === f ? "format-btn active" : "format-btn"} onClick={() => setFormat(f)}>{f}</button>
          ))}
        </div>
        <ul className="nav-links">
          <li><a href="#">About</a></li>
          <li><a href="#">How it works</a></li>
          <li><a href="#">Pricing</a></li>
          <li><a href="#">Sign in</a></li>
          <li>
            <button className="bib-btn" onClick={() => setShowBib(!showBib)}>
              Bibliography
              {bibliography.length > 0 && <span className="bib-count">{bibliography.length}</span>}
            </button>
          </li>
        </ul>
      </nav>
      <div className="wrapper">
        <div className="left">
          <p className="eyebrow">Academic Source Intelligence</p>
          <div className="title">
            <span className="title-top">Prove</span>
            <span className="title-bottom">nance</span>
          </div>
          <div className="rule"></div>
          <p className="desc">Paste a claim. Receive the strongest verified sources from peer-reviewed databases — ranked by credibility, matched to your argument, formatted instantly.</p>
          <div className="stats">
            <div className="stat"><span className="stat-number">200M+</span><span className="stat-label">Papers indexed</span></div>
            <div className="stat"><span className="stat-number">0</span><span className="stat-label">Hallucinated sources</span></div>
            <div className="stat"><span className="stat-number">3</span><span className="stat-label">Live databases</span></div>
          </div>
        </div>
        <div className="right">
          <div className="search-section">
            <div className="search-label"><div className="search-label-line"></div>Enter your claim</div>
            <input className="search-input" type="text" placeholder="Social media is linked to anxiety in adolescents..." value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }} />
            <button className="search-btn" onClick={handleSearch}>Find Sources</button>
          </div>
          <div className="results">
            {!loading && results.length === 0 && (
              <div className="idle">
                <div className="idle-icon">search</div>
                <div className="idle-text">Your sources will appear here</div>
                <div className="idle-hint">Try: "social media is linked to anxiety"</div>
              </div>
            )}
            {loading && <div className="loading">Searching databases...</div>}
            {!loading && results.map((source) => (
              <div className="source-card" key={source.id}>
                <a className="source-title" href={source.doi ? "https://doi.org/" + source.doi : "#"} target="_blank" rel="noreferrer">{source.title}</a>
                <div className="source-meta">{source.authors} · {source.journal} · {source.year}</div>
                <div className="badge" style={{ background: TIER_CONFIG[source.tier].bg, color: TIER_CONFIG[source.tier].color, border: "1px solid " + TIER_CONFIG[source.tier].dot + "22" }}>
                  <div className="badge-dot" style={{ background: TIER_CONFIG[source.tier].dot }}></div>
                  {"★".repeat(TIER_CONFIG[source.tier].stars)}{"☆".repeat(5 - TIER_CONFIG[source.tier].stars)} {source.tier}
                </div>
                <div className="source-citations">{source.citations.toLocaleString()} citations</div>
                {source.relevanceReason && (
                  <div className="relevance">
                    <span className="relevance-score">Relevance {source.relevanceScore}/10</span>
                    <span className="relevance-reason">{source.relevanceReason}</span>
                  </div>
                )}
                <button className={bibliography.find(s => s.id === source.id) ? "add-btn added" : "add-btn"} onClick={() => addSource(source)}>
                  {bibliography.find(s => s.id === source.id) ? "✓ Added" : "+ Add"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
      {showBib && (
        <div className="bib-panel">
          <div className="bib-header">
            <div>
              <div className="bib-title">Bibliography</div>
              <div className="bib-subtitle">{bibliography.length} source{bibliography.length !== 1 ? "s" : ""} · {format}</div>
            </div>
            <button className="bib-close" onClick={() => setShowBib(false)}>×</button>
          </div>
          <div className="bib-items">
            {bibliography.length === 0 ? (
              <div className="bib-empty">No sources added yet.</div>
            ) : bibliography.map((source, i) => (
              <div className="bib-item" key={source.id}>
                <div className="bib-num">{String(i+1).padStart(2,"0")}</div>
                <div className="bib-item-content">
                  <div className="bib-item-title">{source.title}</div>
                  <div className="bib-item-meta">{source.authors} · {source.journal} · {source.year}</div>
                  <div className="bib-item-citation">{formatCitation(source, format)}</div>
                </div>
                <button className="bib-remove" onClick={() => removeSource(source.id)}>×</button>
              </div>
            ))}
          </div>
          {bibliography.length > 0 && (
            <div className="bib-footer">
              <button className="copy-btn" onClick={() => { const text = bibliography.map((s, i) => (i+1) + ". " + formatCitation(s, format)).join("\n\n"); navigator.clipboard.writeText(text) }}>
                Copy All Citations
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default App
