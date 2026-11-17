import { describe, expect, it } from "vitest";
import { NameSearchError, parseCidResponse, parsePropertyResponse, searchCompoundByName } from "@/lib/name-search";

describe("PubChem response parsing", () => {
  it("keeps only positive integer CIDs", () => {
    expect(parseCidResponse({ IdentifierList: { CID: [2244, 0, -3, 1.5, "9"] } })).toEqual([2244]);
  });
  it("returns no CIDs for a malformed payload", () => {
    expect(parseCidResponse({ Fault: { Message: "not found" } })).toEqual([]);
  });
  it("prefers isomeric SMILES over canonical SMILES", () => {
    const c = parsePropertyResponse({
      PropertyTable: {
        Properties: [{ CID: 2244, Title: "Aspirin", IsomericSMILES: "CC(=O)Oc1ccccc1C(=O)O", CanonicalSMILES: "CC(=O)Oc1ccccc1C(=O)O" }],
      },
    });
    expect(c[0]?.smilesKind).toBe("isomeric");
  });
  it("drops candidates that have no SMILES at all", () => {
    const c = parsePropertyResponse({ PropertyTable: { Properties: [{ CID: 1, Title: "X" }, { CID: 2, CanonicalSMILES: "CC" }] } });
    expect(c.map((x) => x.cid)).toEqual([2]);
    expect(c[0]?.smilesKind).toBe("canonical");
  });
});

describe("searchCompoundByName", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchSeq =
    (...responses: Response[]): typeof fetch =>
    () => Promise.resolve(responses.shift() ?? json({}, 500));

  it("returns candidates for a real-looking PubChem reply", async () => {
    const f = fetchSeq(
      json({ IdentifierList: { CID: [2244] } }),
      json({ PropertyTable: { Properties: [{ CID: 2244, Title: "Aspirin", IsomericSMILES: "CC(=O)Oc1ccccc1C(=O)O", MolecularFormula: "C9H8O4" }] } }),
    );
    const c = await searchCompoundByName("aspirin", f);
    expect(c).toHaveLength(1);
    expect(c[0]?.cid).toBe(2244);
  });

  it("returns no candidates on a 404 (name not found) and never invents a SMILES", async () => {
    const f = fetchSeq(json({ Fault: { Message: "NotFound" } }, 404));
    expect(await searchCompoundByName("notadrug", f)).toEqual([]);
  });

  it("throws a network error when the database is unreachable", async () => {
    const f: typeof fetch = () => Promise.reject(new TypeError("failed to fetch"));
    await expect(searchCompoundByName("aspirin", f)).rejects.toThrow(NameSearchError);
  });
});

// Fixture matching the observed live PubChem reply for "Aspirin".
const ASPIRIN_FIXTURE = {
  PropertyTable: {
    Properties: [
      {
        CID: 2244,
        MolecularFormula: "C9H8O4",
        SMILES: "CC(=O)OC1=CC=CC=C1C(=O)O",
        ConnectivitySMILES: "CC(=O)OC1=CC=CC=C1C(=O)O",
        IUPACName: "2-acetyloxybenzoic acid",
        Title: "Aspirin",
      },
    ],
  },
};

describe("current PubChem property names and synonyms", () => {
  it("parses the observed Aspirin reply (SMILES + ConnectivitySMILES)", () => {
    const [c] = parsePropertyResponse(ASPIRIN_FIXTURE);
    expect(c).toMatchObject({ cid: 2244, title: "Aspirin", formula: "C9H8O4", smiles: "CC(=O)OC1=CC=CC=C1C(=O)O", smilesKind: "smiles" });
  });
  it("falls back to ConnectivitySMILES when nothing else is present", () => {
    const [c] = parsePropertyResponse({ PropertyTable: { Properties: [{ CID: 5, ConnectivitySMILES: "CCO" }] } });
    expect(c?.smilesKind).toBe("connectivity");
  });
  it("skips malformed rows and null/empty fields", () => {
    const c = parsePropertyResponse({
      PropertyTable: { Properties: [null, "x", { CID: "2244", SMILES: "CC" }, { CID: 3, SMILES: null, IsomericSMILES: "  " }, { CID: 4, SMILES: "CC" }] },
    });
    expect(c.map((x) => x.cid)).toEqual([4]);
  });
  it("returns nothing for empty or missing property tables", () => {
    expect(parsePropertyResponse({ PropertyTable: { Properties: [] } })).toEqual([]);
    expect(parsePropertyResponse(null)).toEqual([]);
  });
  it("finds Aspirin end-to-end from the observed replies", async () => {
    const seq = [new Response(JSON.stringify({ IdentifierList: { CID: [2244] } })), new Response(JSON.stringify(ASPIRIN_FIXTURE))];
    const c = await searchCompoundByName("Aspirin", () => Promise.resolve(seq.shift() ?? new Response("{}", { status: 500 })));
    expect(c.map((x) => x.cid)).toEqual([2244]);
  });
  it("does not auto-pick: returns every candidate for an ambiguous name", async () => {
    const r = (b: unknown) => new Response(JSON.stringify(b));
    const seq = [
      r({ IdentifierList: { CID: [1, 2] } }),
      r({ PropertyTable: { Properties: [{ CID: 1, SMILES: "CC" }, { CID: 2, SMILES: "CCC" }] } }),
      r({ InformationList: { Information: [{ CID: 1, Synonym: ["ethane", "R-170"] }] } }),
    ];
    const c = await searchCompoundByName("x", () => Promise.resolve(seq.shift()!));
    expect(c.map((x) => x.cid)).toEqual([1, 2]);
    expect(c[0]?.synonyms).toEqual(["ethane", "R-170"]);
  });
});

describe("exact DevTools payload for Aspirin", () => {
  const DEVTOOLS_PAYLOAD = {
    PropertyTable: {
      Properties: [
        {
          CID: 2244,
          Title: "Aspirin",
          MolecularFormula: "C9H8O4",
          SMILES: "CC(=O)OC1=CC=CC=C1C(=O)O",
          ConnectivitySMILES: "CC(=O)OC1=CC=CC=C1C(=O)O",
        },
      ],
    },
  };
  it("returns exactly one candidate with CID 2244, title, formula and the SMILES value", () => {
    const c = parsePropertyResponse(DEVTOOLS_PAYLOAD);
    expect(c).toHaveLength(1);
    expect(c[0]?.cid).toBe(2244);
    expect(c[0]?.title).toBe("Aspirin");
    expect(c[0]?.formula).toBe("C9H8O4");
    expect(c[0]?.smiles).toBe("CC(=O)OC1=CC=CC=C1C(=O)O");
  });
  it("labels the generic SMILES field as 'smiles', not 'isomeric'", () => {
    expect(parsePropertyResponse(DEVTOOLS_PAYLOAD)[0]?.smilesKind).toBe("smiles");
  });
});
