#!/usr/bin/env python3
"""Merge permissions, features, and <queries> into Capacitor's AndroidManifest.xml.

Preserves Capacitor-generated <application> attributes (icon, roundIcon, theme,
@string/app_name label), MainActivity configChanges/launchMode, and FileProvider.
"""

from __future__ import annotations

import os
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "http://schemas.android.com/apk/res/android"
TOOLS_NS = "http://schemas.android.com/tools"
ET.register_namespace("android", ANDROID_NS)
ET.register_namespace("tools", TOOLS_NS)

NAME_ATTR = f"{{{ANDROID_NS}}}name"


def _element_key(elem: ET.Element) -> tuple[str, str]:
    if elem.tag == "package":
        return ("package", elem.attrib.get(NAME_ATTR, ""))
    if elem.tag == "intent":
        action = elem.find("action")
        data = elem.find("data")
        action_name = action.attrib.get(NAME_ATTR, "") if action is not None else ""
        data_scheme = (
            data.attrib.get(f"{{{ANDROID_NS}}}scheme", "")
            if data is not None
            else ""
        )
        data_mime = (
            data.attrib.get(f"{{{ANDROID_NS}}}mimeType", "")
            if data is not None
            else ""
        )
        return ("intent", f"{action_name}|{data_scheme}|{data_mime}")
    return (elem.tag, elem.attrib.get(NAME_ATTR, ""))


def merge_manifest(source_path: str, target_path: str) -> None:
    if not os.path.exists(source_path):
        print(f"Skip merge: source manifest not found: {source_path}")
        return
    if not os.path.exists(target_path):
        print(f"Error: target Capacitor manifest not found: {target_path}", file=sys.stderr)
        sys.exit(1)

    src_tree = ET.parse(source_path)
    src_root = src_tree.getroot()

    tgt_tree = ET.parse(target_path)
    tgt_root = tgt_tree.getroot()

    existing_perms = {
        e.attrib.get(NAME_ATTR)
        for e in tgt_root.findall("uses-permission")
        if e.attrib.get(NAME_ATTR)
    }
    existing_features = {
        e.attrib.get(NAME_ATTR)
        for e in tgt_root.findall("uses-feature")
        if e.attrib.get(NAME_ATTR)
    }

    insert_idx = 0
    for perm in src_root.findall("uses-permission"):
        name = perm.attrib.get(NAME_ATTR)
        if name and name not in existing_perms:
            tgt_root.insert(insert_idx, perm)
            insert_idx += 1
            existing_perms.add(name)

    for feat in src_root.findall("uses-feature"):
        name = feat.attrib.get(NAME_ATTR)
        if name and name not in existing_features:
            tgt_root.insert(insert_idx, feat)
            insert_idx += 1
            existing_features.add(name)

    src_queries = src_root.find("queries")
    if src_queries is not None:
        tgt_queries = tgt_root.find("queries")
        if tgt_queries is None:
            tgt_queries = ET.Element("queries")
            app_elem = tgt_root.find("application")
            if app_elem is not None:
                app_idx = list(tgt_root).index(app_elem)
                tgt_root.insert(app_idx, tgt_queries)
            else:
                tgt_root.append(tgt_queries)

        existing_query_keys = {_element_key(child) for child in list(tgt_queries)}
        for child in list(src_queries):
            key = _element_key(child)
            if key not in existing_query_keys:
                tgt_queries.append(child)
                existing_query_keys.add(key)

    tgt_app = tgt_root.find("application")
    src_app = src_root.find("application")
    if tgt_app is not None:
        tgt_app.set(f"{{{ANDROID_NS}}}allowBackup", "true")
        tgt_app.set(f"{{{ANDROID_NS}}}usesCleartextTraffic", "true")
        tgt_app.set(f"{{{ANDROID_NS}}}requestLegacyExternalStorage", "true")

        src_main_filters: list[ET.Element] = []
        if src_app is not None:
            for src_act in src_app.findall("activity"):
                src_act_name = src_act.attrib.get(NAME_ATTR, "")
                if src_act_name == ".MainActivity" or src_act_name.endswith(".MainActivity"):
                    for flt in src_act.findall("intent-filter"):
                        cats = {c.attrib.get(NAME_ATTR, "") for c in flt.findall("category")}
                        if "android.intent.category.LAUNCHER" not in cats:
                            src_main_filters.append(flt)

        for activity in tgt_app.findall("activity"):
            act_name = activity.attrib.get(NAME_ATTR, "")
            if act_name == ".MainActivity" or act_name.endswith(".MainActivity"):
                activity.set(f"{{{ANDROID_NS}}}windowSoftInputMode", "adjustResize")
                existing_filter_sigs = {
                    (
                        f.find("data").attrib.get(f"{{{ANDROID_NS}}}scheme", "")
                        if f.find("data") is not None
                        else "",
                        f.find("data").attrib.get(f"{{{ANDROID_NS}}}host", "")
                        if f.find("data") is not None
                        else "",
                    )
                    for f in activity.findall("intent-filter")
                }
                for flt in src_main_filters:
                    d = flt.find("data")
                    sig = (
                        d.attrib.get(f"{{{ANDROID_NS}}}scheme", "") if d is not None else "",
                        d.attrib.get(f"{{{ANDROID_NS}}}host", "") if d is not None else "",
                    )
                    if sig not in existing_filter_sigs:
                        activity.append(flt)
                        existing_filter_sigs.add(sig)

    ET.indent(tgt_tree, space="    ")
    tgt_tree.write(target_path, encoding="utf-8", xml_declaration=True)
    print(f"Merged Android permissions and queries into {target_path}")


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "android-apk/AndroidManifest.xml"
    tgt = (
        sys.argv[2]
        if len(sys.argv) > 2
        else "android/app/src/main/AndroidManifest.xml"
    )
    merge_manifest(src, tgt)
