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

Exit code 0 = all checks passed, 1 = at least one failure.
"""

import glob
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

errors = []


def err(msg):
    errors.append(msg)
    print("ERROR: " + msg)


def check_data_json(path):
    rel = os.path.relpath(path, ROOT)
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

    posts = data.get("posts")
    if posts is not None:
        if not isinstance(posts, list):
            err("%s: 'posts' must be a list" % rel)
        else:
            for i, post in enumerate(posts):
                if not isinstance(post, dict):
                    err("%s: posts[%d] must be an object" % (rel, i))
                    continue
                post_id = post.get("post_id")
                if not isinstance(post_id, str) or not post_id:
                    err("%s: posts[%d].post_id must be a non-empty string"
                        % (rel, i))
                if "status" in post and not isinstance(post["status"], str):
                    err("%s: posts[%d].status must be a string" % (rel, i))

    products = data.get("products")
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
        err("no link/app data.json files found")
    for path in targets:
        check_data_json(path)

    check_yaml_files()

    if errors:
        print("\nFAILED: %d error(s)" % len(errors))
        return 1
    print("\nOK: all validations passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
