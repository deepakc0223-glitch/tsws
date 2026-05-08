import re

with open('src/pages/admin/ManageCheckins.jsx', 'r') as f:
    content = f.read()

# Fix line 1
content = content.replace("git push - u origin mainimport", "import")

# Fix conflict 1
conflict_1_pattern = re.compile(r'<<<<<<< HEAD\n(.*?)\n=======\n(?:.*?)\n>>>>>>> 51fea14d4a1db41656e32daf5b68464e5d71bd51\n', re.DOTALL)
content = conflict_1_pattern.sub(r'\1\n', content)

with open('src/pages/admin/ManageCheckins.jsx', 'w') as f:
    f.write(content)
