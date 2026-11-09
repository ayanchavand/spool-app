#!/usr/bin/env python3
"""
Build script to package the Spool Blender Add-on / Extension into installable zip archives.
Generates:
  1. spool.zip                         (Blender 4.2 / 4.3 / 4.4 / 5.0+ Extension format)
  2. spool_extension.zip               (Alias for Blender 4.2+ Extension format)
  3. spool_blender.zip                 (Add-on format with nested root directory)
  4. reference_vault.zip               (Legacy alias)
  5. reference_vault_extension.zip     (Legacy alias)
  6. refvault_blender.zip              (Legacy alias)
"""

import os
import shutil
import zipfile
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

def build_addons():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src_dir = os.path.join(repo_root, "apps", "blender-addon")

    if not os.path.exists(src_dir):
        print(f"Error: Source directory not found: {src_dir}")
        return

    # 1. Blender 4.2 - 5.0+ Extension ZIP (spool.zip) - files directly at root
    spool_ext_path = os.path.join(repo_root, "spool.zip")
    with zipfile.ZipFile(spool_ext_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(src_dir):
            dirs[:] = [d for d in dirs if d != "__pycache__" and not d.startswith(".")]
            for file in files:
                if file.endswith(".pyc") or file.startswith("."):
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, src_dir)
                zf.write(full_path, rel_path)

    # Aliases for extension ZIP
    spool_alias_ext = os.path.join(repo_root, "spool_extension.zip")
    shutil.copyfile(spool_ext_path, spool_alias_ext)

    legacy_ext_path = os.path.join(repo_root, "reference_vault.zip")
    shutil.copyfile(spool_ext_path, legacy_ext_path)

    legacy_alias_ext = os.path.join(repo_root, "reference_vault_extension.zip")
    shutil.copyfile(spool_ext_path, legacy_alias_ext)

    print(f"✅ Built Spool Extension ZIP: {spool_ext_path} ({os.path.getsize(spool_ext_path):,} bytes)")
    print(f"   -> Aliased to {spool_alias_ext}, {legacy_ext_path}, {legacy_alias_ext}")

    # 2. Add-on ZIP (spool_blender.zip) - nested inside spool/
    spool_addon_path = os.path.join(repo_root, "spool_blender.zip")
    with zipfile.ZipFile(spool_addon_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(src_dir):
            dirs[:] = [d for d in dirs if d != "__pycache__" and not d.startswith(".")]
            for file in files:
                if file.endswith(".pyc") or file.startswith("."):
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, src_dir)
                arcname = os.path.join("spool", rel_path)
                zf.write(full_path, arcname)

    # Legacy nested ZIP (refvault_blender.zip) - nested inside refvault_blender/
    legacy_standard_path = os.path.join(repo_root, "refvault_blender.zip")
    with zipfile.ZipFile(legacy_standard_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(src_dir):
            dirs[:] = [d for d in dirs if d != "__pycache__" and not d.startswith(".")]
            for file in files:
                if file.endswith(".pyc") or file.startswith("."):
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, src_dir)
                arcname = os.path.join("refvault_blender", rel_path)
                zf.write(full_path, arcname)

    # Also update apps/blender-addon.zip & apps/spool_blender.zip
    apps_addon_path = os.path.join(repo_root, "apps", "blender-addon.zip")
    shutil.copyfile(spool_addon_path, apps_addon_path)

    apps_spool_path = os.path.join(repo_root, "apps", "spool_blender.zip")
    shutil.copyfile(spool_addon_path, apps_spool_path)

    print(f"✅ Built Spool Add-on ZIP: {spool_addon_path} ({os.path.getsize(spool_addon_path):,} bytes)")
    print(f"✅ Built Legacy Add-on ZIP: {legacy_standard_path} ({os.path.getsize(legacy_standard_path):,} bytes)")
    print(f"✅ Updated apps zip bundles.")

if __name__ == "__main__":
    build_addons()
