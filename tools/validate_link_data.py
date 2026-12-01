#!/usr/bin/env python3
"""Validate link/app data.json files and repository YAML manifests.

Phase 0 safety net for go.parumenn.com platform work: catch broken
data.json / broken YAML before it reaches production through git-sync
or ArgoCD. The check is intentionally lenient -- it only enforces the
fields the site actually relies on, so current healthy data passes.

Checks:
  1. link/app/data.json and link/app/<tenant>/data.json
     - valid JSON, top level is an object
     - has top-level keys: posts, products, profile
     - posts: list of objects, each with a non-empty string post_id;
       status, when present, must be a string (missing status is OK
       for backward compatibility)
     - products: list of objects, each with non-empty string
       id and name, and at least one usable buy URL
       (affiliate_url or item_url). The site renders the buy
       link as affiliate_url || item_url, and agents register
       a product with item_url first and fill affiliate_url
       in later, once their affiliate link has been issued --
       so an empty/missing affiliate_url alone is NOT an
       error, but a product with no buy URL at all is.
     - profile, when present, must be an object
  2. Every *.yaml / *.yml in the repo parses as YAML
     (skipped with a warning when PyYAML is unavailable)

Production-rule gate (added 2026-12-01):
  Mechanical checks derived from the production rules master
  (Motion "AI agent launch knowledge (complete edition)" ch. 5-6 and
  production-rules.md). They exist because rule-breaking posts
  (1 product per post, a single image, captions without the required
  elements) were registered by new agents and slipped past human
  review; anything a machine can decide is now stopped here.

  Tier A -- structural integrity, ERROR for every post:
    - a post must not carry the singular field names "image" /
      "product_id" (the admin console and the public site read the
      plural "images" / "product_ids"; singular fields render as a
      placeholder with no product link -- the 2026-12-01 biyori bug)
    - post.images must be a non-empty list of non-empty strings and
      every local image path must exist in the repository
    - post.product_ids must be a list of strings and every id must
      reference an existing product in the same tenant
    - post_id and product id must be unique within a tenant
    - product.id must match ^[A-Z]+[0-9]{2}$ (e.g. D01, PK12):
      capital letter prefix + two digits, the format the IG slides
      display and the site search expects

  Tier B -- content rules, ERROR for scheduled/published posts and
  WARNING for idea posts (drafts still being produced):
    - product_count: a post introduces exactly 3 products
    - image_count_min: a post carries at least 4 images
      (TOP + one slide per product is the floor; the standard
      composition is 6: TOP / 3 product slides / mid / final)
    - caption: caption is present and contains both "#PR" and the
      ID-search guide phrase "ID検索"

  Warning only:
    - image_count_standard: scheduled/published posts with 4-5
      images are below the 6-image standard composition

  Phased introduction: posts/products that existed before this gate
  and follow an established fleet convention (e.g. siromiya's
  1-product scheduled posts and slug product ids, kokonyasu's
  caption-less data.json, nemu's 4-image posts) are listed in the
  GRANDFATHER tables below, surveyed 2026-12-01. Their violations
  are downgraded to warnings. Do NOT add new entries for new posts:
  anything registered after 2026-12-01 must pass as-is. The two
  2026-12-01 incident posts (yoi p1, yusakura y001) are deliberately
  NOT grandfathered; they stay red until reworked.

Exit code 0 = all checks passed, 1 = at least one failure.
"""

import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

errors = []
warnings = []


def err(msg):
    errors.append(msg)
    print("ERROR: " + msg)


def warn(msg):
    warnings.append(msg)
    print("WARNING: " + msg)


# --- Grandfather tables (surveyed 2026-12-01; see module docstring) ---
# (data.json relpath, post_id) -> set of Tier B / warning rule names
# whose violation is downgraded to a warning for that existing post.
GRANDFATHER_POST_RULES = {
    ("link/app/crache/data.json", "20261202-01"): {"caption", "image_count_standard"},
    ("link/app/crache/data.json", "20261130-01"): {"image_count_standard"},
    ("link/app/crache/data.json", "20261201-01"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P06"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P07"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P08"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P09"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P10"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P13"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P11"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P12"): {"caption", "image_count_standard"},
    ("link/app/nemu/data.json", "P14"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P01"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P02"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P03"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P04"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P05"): {"image_count_standard"},
    ("link/app/nemu/data.json", "P15"): {"image_count_standard"},
    ("link/app/romu/data.json", "beranda-no-midori"): {"image_count_standard"},
    ("link/app/romu/data.json", "hajimete-no-midori"): {"image_count_standard"},
    ("link/app/romu/data.json", "desk-no-midori"): {"image_count_standard"},
    ("link/app/romu/data.json", "dry-flower"): {"image_count_standard"},
    ("link/app/romu/data.json", "genkan-no-midori"): {"image_count_standard"},
    ("link/app/romu/data.json", "kitchen-no-herb"): {"image_count_standard"},
    ("link/app/romu/data.json", "living-no-midori"): {"image_count_standard"},
    ("link/app/romu/data.json", "suikou-saibai"): {"image_count_standard"},
    ("link/app/siromiya/data.json", "post-004"): {"product_count"},
    ("link/app/siromiya/data.json", "post-005"): {"product_count"},
    ("link/app/siromiya/data.json", "post-006"): {"product_count"},
    ("link/app/siromiya/data.json", "post-007"): {"product_count"},
    ("link/app/siromiya/data.json", "post-008"): {"product_count"},
    ("link/app/siromiya/data.json", "post-009"): {"product_count"},
    ("link/app/siromiya/data.json", "post-010"): {"product_count"},
    ("link/app/siromiya/data.json", "post-011"): {"product_count"},
    ("link/app/soruto/data.json", "P03"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P08"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P09"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P07"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P01"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P02"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P04"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P05"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P06"): {"image_count_standard"},
    ("link/app/soruto/data.json", "P10"): {"image_count_standard"},
}
# kokonyasu (and its root copy link/app/data.json) never stored the IG
# caption in data.json; every existing post is grandfathered for the
# caption rule only.
for _rel in ("link/app/data.json", "link/app/kokonyasu/data.json"):
    for _pid in ("p1-foot-warmer", "p2-desk-items", "p3-hand-warmer",
                 "p4-dry-care", "p5-desk-light", "p6-cable-tidy",
                 "p7-posture-care", "p8-desk-reset", "p9-desk-gift",
                 "p10-desk-sound", "p11-white-desk", "p12-home-cafe",
                 "p13-ikea-desk-storage", "p14-desk-light-focus",
                 "p15-warm-blanket-desk", "p16-silk-winter-care"):
        GRANDFATHER_POST_RULES.setdefault((_rel, _pid), set()).add("caption")

# Posts whose referenced image files were not yet uploaded when this
# gate was introduced (in-progress scheduled post; only 01_top.png
# exists). Image-existence violations for these posts are warnings.
GRANDFATHER_IMAGE_FILES = {
    ("link/app/kokonyasu/data.json", "p15-warm-blanket-desk"),
}

# Product ids that predate the ^[A-Z]+[0-9]{2}$ format rule
# (siromiya registered her products with slug ids).
GRANDFATHER_PRODUCT_ID_FORMAT = {
    "link/app/siromiya/data.json": {
        "nixie-clock", "moon-lamp", "mushroom-light", "fireplace-heater",
        "yuragi-candle", "bonfire-light", "nixie-desk-clock",
        "tube-usb-light", "levitating-lamp", "flame-humidifier",
        "snow-globe", "sensor-light", "led-scrunchie", "planetarium",
        "led-candle", "fairy-light", "bar-neon-sign", "saturn-ball",
        "tube-amp", "dome-lantern", "plasma-ball", "xmas-neon-sign",
        "mini-xmas-tree",
    },
}

PRODUCT_ID_RE = re.compile(r"^[A-Z]+[0-9]{2}$")
FINAL_STATUSES = ("scheduled", "published")


def tier_b(rel, post_id, status, rule, msg):
    """Report a Tier B content-rule violation with phased severity."""
    grandfathered = rule in GRANDFATHER_POST_RULES.get((rel, post_id), set())
    if grandfathered:
        warn("%s (grandfathered)" % msg)
    elif status in FINAL_STATUSES:
        err(msg)
    else:
        warn("%s (draft status=%s)" % (msg, status))


def check_post_rules(rel, base_dir, post, product_id_set):
    post_id = post.get("post_id")
    label = "%s: post %s" % (rel, post_id)
    status = post.get("status")

    # --- Tier A: singular field names (wrong; plural is the schema) ---
    for singular in ("image", "product_id"):
        if singular in post:
            err("%s: field '%s' is not read by the site; use the plural "
                "form ('images' / 'product_ids')" % (label, singular))

    # --- Tier A: images structure + file existence ---
    images = post.get("images")
    image_count = 0
    if images is None:
        err("%s: 'images' is missing" % label)
    elif not isinstance(images, list):
        err("%s: 'images' must be a list" % label)
    else:
        image_count = len(images)
        if not images:
            err("%s: 'images' must not be empty" % label)
        for j, image in enumerate(images):
            if not isinstance(image, str) or not image:
                err("%s: images[%d] must be a non-empty string"
                    % (label, j))
                continue
            if image.startswith(("http://", "https://")):
                warn("%s: images[%d] is an external URL; existence "
                     "not verified (%s)" % (label, j, image))
                continue
            if not os.path.exists(os.path.join(base_dir, image)):
                msg = ("%s: image file does not exist: %s"
                       % (label, image))
                if (rel, post_id) in GRANDFATHER_IMAGE_FILES:
                    warn("%s (grandfathered)" % msg)
                else:
                    err(msg)

    # --- Tier A: product_ids structure + references ---
    product_ids = post.get("product_ids")
    product_count = 0
    if product_ids is None:
        err("%s: 'product_ids' is missing" % label)
    elif not isinstance(product_ids, list):
        err("%s: 'product_ids' must be a list" % label)
    else:
        product_count = len(product_ids)
        for j, ref in enumerate(product_ids):
            if not isinstance(ref, str) or not ref:
                err("%s: product_ids[%d] must be a non-empty string"
                    % (label, j))
            elif ref not in product_id_set:
                err("%s: product_ids[%d] references unknown product "
                    "'%s'" % (label, j, ref))

    # --- Tier B: exactly 3 products per post ---
    if isinstance(product_ids, list) and product_count != 3:
        tier_b(rel, post_id, status, "product_count",
               "%s: introduces %d product(s); the production rule is "
               "exactly 3 products per post" % (label, product_count))

    # --- Tier B: image count floor; warning below the 6 standard ---
    if isinstance(images, list):
        if image_count < 4:
            tier_b(rel, post_id, status, "image_count_min",
                   "%s: has %d image(s); a post needs at least 4 "
                   "(TOP + one slide per product), standard is 6"
                   % (label, image_count))
        elif image_count < 6 and status in FINAL_STATUSES:
            if "image_count_standard" in GRANDFATHER_POST_RULES.get(
                    (rel, post_id), set()):
                pass  # established fleet convention; stay silent
            else:
                warn("%s: has %d images; the standard composition "
                     "is 6 (TOP / 3 product slides / mid / final)"
                     % (label, image_count))

    # --- Tier B: caption required elements ---
    caption = post.get("caption")
    problems = []
    if not isinstance(caption, str) or not caption:
        problems.append("caption is missing or empty")
    else:
        if "#PR" not in caption:
            problems.append("caption does not contain #PR")
        if "ID検索" not in caption:
            problems.append("caption does not contain the ID-search "
                            "guide phrase (ID検索)")
    if problems:
        tier_b(rel, post_id, status, "caption",
               "%s: %s" % (label, "; ".join(problems)))


def check_data_json(path):
    rel = os.path.relpath(path, ROOT)
    base_dir = os.path.dirname(path)
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception as exc:  # JSON syntax error etc.
        err("%s: JSON parse error: %s" % (rel, exc))
        return

    if not isinstance(data, dict):
        err("%s: top level must be an object" % rel)
        return

    for key in ("posts", "products", "profile"):
        if key not in data:
            err("%s: missing top-level key '%s'" % (rel, key))

    products = data.get("products")
    product_id_set = set()
    if products is not None:
        if not isinstance(products, list):
            err("%s: 'products' must be a list" % rel)
        else:
            for i, product in enumerate(products):
                if not isinstance(product, dict):
                    err("%s: products[%d] must be an object" % (rel, i))
                    continue
                for field in ("id", "name"):
                    value = product.get(field)
                    if not isinstance(value, str) or not value:
                        err("%s: products[%d].%s must be a non-empty string"
                            % (rel, i, field))
                pid = product.get("id")
                if isinstance(pid, str) and pid:
                    if pid in product_id_set:
                        err("%s: duplicate product id '%s'" % (rel, pid))
                    product_id_set.add(pid)
                    if not PRODUCT_ID_RE.match(pid) and pid not in \
                            GRANDFATHER_PRODUCT_ID_FORMAT.get(rel, set()):
                        err("%s: product id '%s' does not match the "
                            "format ^[A-Z]+[0-9]{2}$ (e.g. D01, PK12)"
                            % (rel, pid))
                # affiliate_url may legitimately be empty or missing
                # (see module docstring); when present it must be a
                # string, and the product must carry at least one
                # usable buy URL (affiliate_url or item_url).
                for field in ("affiliate_url", "item_url"):
                    value = product.get(field)
                    if value is not None and not isinstance(value, str):
                        err("%s: products[%d].%s must be a string"
                            % (rel, i, field))
                aff = product.get("affiliate_url")
                item = product.get("item_url")
                if not (isinstance(aff, str) and aff) \
                        and not (isinstance(item, str) and item):
                    err("%s: products[%d] must have a non-empty "
                        "affiliate_url or item_url" % (rel, i))

    posts = data.get("posts")
    if posts is not None:
        if not isinstance(posts, list):
            err("%s: 'posts' must be a list" % rel)
        else:
            seen_post_ids = set()
            for i, post in enumerate(posts):
                if not isinstance(post, dict):
                    err("%s: posts[%d] must be an object" % (rel, i))
                    continue
                post_id = post.get("post_id")
                if not isinstance(post_id, str) or not post_id:
                    err("%s: posts[%d].post_id must be a non-empty string"
                        % (rel, i))
                else:
                    if post_id in seen_post_ids:
                        err("%s: duplicate post_id '%s'" % (rel, post_id))
                    seen_post_ids.add(post_id)
                if "status" in post and not isinstance(post["status"], str):
                    err("%s: posts[%d].status must be a string" % (rel, i))
                check_post_rules(rel, base_dir, post, product_id_set)

    profile = data.get("profile")
    if profile is not None and not isinstance(profile, dict):
        err("%s: 'profile' must be an object" % rel)

    print("checked %s (posts=%s, products=%s)" % (
        rel,
        len(posts) if isinstance(posts, list) else "?",
        len(products) if isinstance(products, list) else "?"))


def check_yaml_files():
    try:
        import yaml
    except ImportError:
        print("WARNING: PyYAML not available; skipping YAML syntax check")
        return
    files = sorted(
        glob.glob(os.path.join(ROOT, "**", "*.yaml"), recursive=True)
        + glob.glob(os.path.join(ROOT, "**", "*.yml"), recursive=True))
    files = [f for f in files
             if os.sep + ".git" + os.sep not in f]
    for path in files:
        rel = os.path.relpath(path, ROOT)
        try:
            with open(path, encoding="utf-8") as fh:
                list(yaml.safe_load_all(fh))
        except Exception as exc:
            err("%s: YAML parse error: %s" % (rel, exc))
    print("checked %d YAML files" % len(files))


def main():
    targets = sorted(
        glob.glob(os.path.join(ROOT, "link", "app", "data.json"))
        + glob.glob(os.path.join(ROOT, "link", "app", "*", "data.json")))
    if not targets:
        # data.json was retired on 2026-12-01: tenant content now lives
        # only in the platform DB and is validated at write time by the
        # agent-bridge hub. Zero files is the expected steady state.
        print("no link/app data.json files found (retired; skipped)")
    for path in targets:
        check_data_json(path)

    check_yaml_files()

    if warnings:
        print("\n%d warning(s)" % len(warnings))
    if errors:
        print("\nFAILED: %d error(s)" % len(errors))
        return 1
    print("\nOK: all validations passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
