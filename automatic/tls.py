"""Create a private, localhost-only development certificate without exporting a CA key.

This command never modifies a certificate trust store. A user may manually trust
the generated public root certificate in their own Windows account. No network
calls are needed to generate the files.
"""
from __future__ import annotations
import ipaddress, os, ssl
from pathlib import Path
from datetime import datetime, timedelta, timezone
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID
from .engine import Settings

FILES = ("localhost.pem", "localhost-key.pem", "atlas-local-root.pem", "atlas-local-root.cer")

def paths(data_dir: Path):
    return tuple(data_dir / "tls" / name for name in FILES)

def _write_private(path: Path, data: bytes):
    # Exclusive creation prevents accidentally replacing existing credentials.
    # On Windows the files inherit the user's private profile directory ACL.
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
        f.write(data)

def generate(data_dir: Path):
    cert, key, root_pem, root_der = paths(data_dir)
    if all(p.is_file() for p in (cert,key,root_pem,root_der)):
        validate(data_dir)
        return paths(data_dir)
    if any(p.exists() for p in (cert,key,root_pem,root_der)):
        raise ValueError("An incomplete TLS setup exists. Do not overwrite it. Preserve the folder and review the renewal instructions.")
    cert.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    now = datetime.now(timezone.utc)
    until = now + timedelta(days=365)
    root_key = rsa.generate_private_key(public_exponent=65537,key_size=3072)
    leaf_key = rsa.generate_private_key(public_exponent=65537,key_size=2048)
    root_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,"Atlas Command Center Local HTTPS " + os.urandom(5).hex())])
    leaf_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,"localhost")])
    def builder(subject, issuer, public_key):
        return (x509.CertificateBuilder().subject_name(subject).issuer_name(issuer)
                .public_key(public_key).serial_number(x509.random_serial_number())
                .not_valid_before(now-timedelta(minutes=5)).not_valid_after(until))
    root = (builder(root_name,root_name,root_key.public_key())
        .add_extension(x509.BasicConstraints(ca=True,path_length=0),critical=True)
        .add_extension(x509.KeyUsage(digital_signature=False,content_commitment=False,key_encipherment=False,
            data_encipherment=False,key_agreement=False,key_cert_sign=True,crl_sign=True,encipher_only=False,decipher_only=False),critical=True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(root_key.public_key()),critical=False)
        .add_extension(x509.NameConstraints(permitted_subtrees=[
            x509.DNSName("localhost"),x509.IPAddress(ipaddress.ip_network("127.0.0.1/32"))], excluded_subtrees=None),critical=True)
        .sign(root_key,hashes.SHA256()))
    leaf = (builder(leaf_name,root_name,leaf_key.public_key())
        .add_extension(x509.BasicConstraints(ca=False,path_length=None),critical=True)
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost"),x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]),critical=False)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]),critical=False)
        .add_extension(x509.KeyUsage(digital_signature=True,content_commitment=False,key_encipherment=True,
            data_encipherment=False,key_agreement=False,key_cert_sign=False,crl_sign=False,encipher_only=False,decipher_only=False),critical=True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(leaf_key.public_key()),critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(root_key.public_key()),critical=False)
        .sign(root_key,hashes.SHA256()))
    # The one-time issuing key is never serialized or placed on disk.
    del root_key
    _write_private(key,leaf_key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    _write_private(cert,leaf.public_bytes(serialization.Encoding.PEM))
    _write_private(root_pem,root.public_bytes(serialization.Encoding.PEM))
    _write_private(root_der,root.public_bytes(serialization.Encoding.DER))
    validate(data_dir)
    return paths(data_dir)

def validate(data_dir: Path):
    cert,key,root_pem,root_der=paths(data_dir)
    if not all(p.is_file() for p in (cert,key,root_pem,root_der)):
        raise ValueError("TLS files are missing. Run python -m automatic.tls first.")
    leaf=x509.load_pem_x509_certificate(cert.read_bytes())
    root=x509.load_pem_x509_certificate(root_pem.read_bytes())
    if root.public_bytes(serialization.Encoding.DER)!=root_der.read_bytes():
        raise ValueError("Public root certificate files differ. Review the local TLS setup.")
    leaf.verify_directly_issued_by(root)
    root.verify_directly_issued_by(root)
    now=datetime.now(timezone.utc)
    if any(not(p.not_valid_before_utc <= now < p.not_valid_after_utc) for p in (leaf,root)):
        raise ValueError("TLS certificate is not currently valid. Review the renewal instructions.")
    san=leaf.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    if san.get_values_for_type(x509.DNSName)!=["localhost"] or san.get_values_for_type(x509.IPAddress)!=[ipaddress.ip_address("127.0.0.1")]:
        raise ValueError("Atlas TLS certificate is not limited to loopback names.")
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(cert),str(key))
    return cert,key

def main():
    try:
        _,_,_,public_root=generate(Settings.from_env().data_dir)
    except (ValueError,OSError) as exc:
        raise SystemExit(str(exc)) from None
    cert=x509.load_der_x509_certificate(public_root.read_bytes())
    print("Local certificate ready. No trust store has been modified.")
    print("Public root:",public_root)
    print("Windows thumbprint (SHA-1 identifier):", cert.fingerprint(hashes.SHA1()).hex().upper())
    print("Trust only this locally generated public root in your current user account after reviewing it.")
    print("Never share the localhost-key.pem private key.")
    print("See automatic/README.md for trust setup, removal and renewal.")

if __name__=="__main__":
    main()
