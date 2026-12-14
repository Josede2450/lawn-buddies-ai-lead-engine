"""Random SYNTHETIC business directory for live demos.

Every call produces a new batch of fictional businesses (unseeded), so pressing
"Run discovery" repeatedly shows different prospects. The fixed seed-42 file in
sample_data/ is untouched and still used by tests and evaluation.
"""
import random
import secrets

# (category, name pattern, description pattern, plausible lawn-care fit)
_TYPES = [
    ("apartment_complex", "{n} Apartments", "Apartment complex with {u} units, outdoor common areas, a courtyard and landscaped entrance beds.", True),
    ("apartment_complex", "{n} Gardens Residences", "Garden-style apartments ({u} units) spread across several buildings with lawns between them.", True),
    ("hotel", "{n} Inn & Suites", "Mid-size hotel with front lawn, landscaped parking islands and a seasonal patio garden.", True),
    ("hotel", "{n} Lodge", "Boutique hotel with a wedding lawn, rose garden and tree-lined drive.", True),
    ("office_building", "{n} Corporate Park", "Office park on a {a}-acre campus with lawns and tree-lined walkways.", True),
    ("office_building", "{n} Consulting", "Accounting firm leasing a suite on the 14th floor of a downtown tower.", False),
    ("shopping_center", "{n} Plaza", "Strip shopping center with parking lot islands, perimeter shrubs and a grass berm along the road.", True),
    ("school", "{n} Montessori Academy", "Private school with playing fields, front lawn and garden beds near the entrance.", True),
    ("school", "{n} Learning Center", "Daycare center with a fenced play yard, small lawn and flower beds by the drop-off loop.", True),
    ("hoa_community", "{n} Village HOA", "Townhome community of {u} homes with shared green spaces, entrance landscaping and a clubhouse lawn.", True),
    ("hoa_community", "{n} Estates Association", "Homeowners association for {u} single-family homes with common-area lawns and a retention pond.", True),
    ("property_management_company", "{n} Property Group", "Property management company overseeing {u} single-family rentals in the area.", True),
    ("restaurant", "{n} Bistro", "Restaurant in a standalone building with a small front lawn and planters by the outdoor seating.", True),
    ("restaurant", "{n} Noodle Bar", "Counter-service restaurant located inside a shopping mall food court.", False),
    ("online_or_virtual_business", "{n} Digital Studio", "Web design agency that works fully remotely; no physical office.", False),
    ("retail_store", "{n} Phone Repair", "Small phone repair kiosk inside an indoor mall.", False),
    ("retail_store", "{n} Garden Market", "Farm stand and garden shop with display beds, a grass picnic area and roadside plantings.", True),
    ("medical_facility", "{n} Family Medicine", "Medical office building with a parking lot and some shrubs along the front walkway.", True),
    ("medical_facility", "{n} Senior Living", "Assisted-living community with walking paths, courtyard gardens and wide lawns residents use daily.", True),
    ("religious_facility", "{n} Community Church", "Church with a large front lawn, memorial garden and parking lot islands.", True),
    ("sports_facility", "{n} Athletic Club", "Sports club with two grass soccer fields, a picnic lawn and landscaped entrance.", True),
    ("warehouse", "{n} Logistics Center", "Distribution warehouse with a grass buffer strip along the road and a few shrubs at the office entrance.", True),
]
_WORD_A = ["Cedar", "Juniper", "Silver", "Harbor", "Fox", "Stone", "Wren", "Blue", "Copper", "Lantern", "Ivy", "Star",
           "Hawthorne", "Briar", "Summit", "Maple", "Willow", "Aspen", "Heron", "Laurel", "Meadow", "Oak", "Pine",
           "River", "Sparrow", "Sunny", "Thistle", "Clover", "Amber", "Birch"]
_WORD_B = ["Hollow", "Ridge", "Brook", "View", "glove", "field", "Hill", "bell", "Creek", "Point", "Gate", "ling",
           "Crest", "wood", "Pines", "Run", "Haven", "Grove", "Bend", "Landing", "Park", "Shore", "Valley", "Springs"]
_NJ_TOWNS = [("Freehold", "07728"), ("Marlboro", "07746"), ("Holmdel", "07733"), ("Red Bank", "07701"),
             ("Old Bridge", "08857"), ("East Brunswick", "08816"), ("Edison", "08817"), ("Toms River", "08753"),
             ("Brick", "08723"), ("Paramus", "07652"), ("Ridgewood", "07450"), ("Manalapan", "07726"),
             ("Wayne", "07470"), ("Montclair", "07042"), ("Morristown", "07960"), ("Hackensack", "07601"),
             ("Cherry Hill", "08002"), ("Princeton", "08540"), ("Westfield", "07090"), ("Elmwood Park", "07407"),
             ("Asbury Park", "07712"), ("Hoboken", "07030"), ("Clifton", "07011"), ("Somerville", "08876")]
_OUT_OF_STATE = [("Philadelphia", "PA", "19103"), ("Stamford", "CT", "06901"), ("Allentown", "PA", "18101"),
                 ("Yonkers", "NY", "10701"), ("Staten Island", "NY", "10301")]
_FIRST = ["Avery", "Jordan", "Riley", "Morgan", "Casey", "Taylor", "Quinn", "Rowan", "Skyler", "Emerson", "Harper",
          "Reese", "Parker", "Dakota", "Hayden", "Sage", "Marlow", "Ellis", "Kendall", "Blair"]
_LAST = ["Fernwood", "Maplecrest", "Birchfield", "Oakhaven", "Thistledown", "Willowby", "Cloverdale", "Ashgrove",
         "Pinehurst", "Brookmere", "Elmsworth", "Hollins", "Larkspur", "Meadowcroft", "Rosedale"]
_STREETS = ["Elm", "Oak", "Main", "Route 9", "Park", "Mill", "Church", "Lake", "Ridge", "Highland", "Center", "Broad"]
_NOTES = [
    "Posted on the synthetic community board that they are seeking a new landscaping vendor for next season.",
    "Fictional review mentions the grounds have looked overgrown this summer.",
    "Recently opened a second location with a large lawn (synthetic note).",
]


def _name(rng: random.Random) -> str:
    a, b = rng.choice(_WORD_A), rng.choice(_WORD_B)
    return f"{a}{b}" if b[0].islower() else f"{a} {b}"


def generate(count: int = 12) -> list[dict]:
    """A new random batch of fictional businesses. Never real data."""
    rng = random.Random(secrets.randbits(64))
    batch = secrets.token_hex(3).upper()
    used: set[str] = set()
    recs = []
    for i in range(1, count + 1):
        cat, name_t, desc_t, fit = rng.choice(_TYPES)
        name = name_t.format(n=_name(rng))
        while name in used:
            name = name_t.format(n=_name(rng))
        used.add(name)
        if rng.random() < 0.85:
            (city, zip_code), state = rng.choice(_NJ_TOWNS), "NJ"
        else:
            city, state, zip_code = rng.choice(_OUT_OF_STATE)
        rec = {
            "id": f"SYN-LIVE-{batch}-{i:02d}", "business_name": name, "category": cat,
            "description": desc_t.format(u=rng.choice([24, 48, 60, 96, 120, 200]), a=rng.choice([2, 3, 5, 8, 12])),
            "address": f"{rng.randint(10, 990)} {rng.choice(_STREETS)} St (fictional)",
            "city": city, "state": state, "zip_code": zip_code, "synthetic": True,
        }
        if rng.random() < 0.6:
            rec["property_size"] = rng.choice(["about 2 acres", "1.5 acres", "approx. 4 acres", "small lot", "about 10 acres"])
        if rng.random() < 0.5:
            first, last = rng.choice(_FIRST), rng.choice(_LAST)
            rec["contact_name"] = f"{first} {last} (facilities)"
            rec["phone"] = f"732-555-01{rng.randint(0, 99):02d}"
        if fit and rng.random() < 0.15:
            rec["notes"] = rng.choice(_NOTES)
        recs.append(rec)
    return recs
