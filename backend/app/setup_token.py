"""Generate an untracked code for first admin setup."""
import os
from pathlib import Path
from secrets import token_urlsafe


def main():
    path = Path(__file__).resolve().parents[1] / ".omniflow-setup"
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        print("Kurulum kodu zaten mevcut:")
    else:
        with os.fdopen(descriptor, "w", encoding="ascii") as file:
            file.write(token_urlsafe(32) + "\n")
        print("Kurulum kodu oluşturuldu:")
    print(path)


if __name__ == "__main__":
    main()
