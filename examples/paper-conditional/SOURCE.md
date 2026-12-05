# The running example, stated with `sh:or`

The same condition as `examples/paper-target-where`, written as the SHACL 1.0
implication `sh:or ( [ sh:not C ] T )`. The validator accepts and rejects the same
data as the `sh:targetWhere` version, but the form does not read an `sh:or` as a
conditional field: with structured data and no variables the record is reported
invalid at the node, and no variables field appears.
